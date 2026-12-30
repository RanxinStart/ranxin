import { execFile } from "node:child_process";
import { cpus, freemem, totalmem } from "node:os";
import { promisify } from "node:util";
import {
  type LocalModel,
  type MachineSample,
  performanceModes,
  type ResourceTask,
} from "../../../../shared/local-models.ts";

function cpuTicks() {
  const list = cpus();
  return {
    cores: list.length,
    idle: list.reduce((n, c) => n + c.times.idle, 0),
    total: list.reduce((n, c) => n + Object.values(c.times).reduce((a, b) => a + b, 0), 0),
  };
}
let previous = cpuTicks();
export function parseGpu(raw: string): MachineSample["gpu"] {
  const [name, load = "", memory = "", free = "", power = "N/A", temp = "N/A"] = raw
    .trim()
    .split(/,\s*/);
  if (!name || ![load, memory, free].every((x) => x && Number.isFinite(Number(x))) || +memory <= 0)
    return null;
  return {
    name,
    load: +load,
    memory: +memory,
    free: +free,
    power: Number.isFinite(+power) ? +power : null,
    temperature: Number.isFinite(+temp) ? +temp : null,
  };
}
async function sample(): Promise<MachineSample> {
  let gpu: MachineSample["gpu"] = null;
  try {
    const { stdout } = await promisify(execFile)(
      "nvidia-smi",
      [
        "--id=0",
        "--query-gpu=name,utilization.gpu,memory.total,memory.free,power.draw,temperature.gpu",
        "--format=csv,noheader,nounits",
      ],
      { windowsHide: true, timeout: 2500 },
    );
    gpu = parseGpu(stdout);
  } catch {
    /* CPU-only machines may not have NVIDIA drivers. */
  }
  const now = cpuTicks(),
    elapsed = now.total - previous.total;
  const cpu =
    elapsed > 0
      ? Math.min(100, Math.max(0, Math.round(100 * (1 - (now.idle - previous.idle) / elapsed))))
      : null;
  previous = now;
  return {
    at: Date.now(),
    cpu,
    cores: now.cores,
    ram: Math.floor(totalmem() / 2 ** 20),
    free: Math.floor(freemem() / 2 ** 20),
    gpu,
  };
}
let last: MachineSample | undefined;
let reading: Promise<MachineSample> | undefined;
export function resources() {
  if (last && Date.now() - last.at < 750) return Promise.resolve(last);
  reading ??= sample()
    .then((value) => (last = value))
    .finally(() => {
      reading = undefined;
    });
  return reading;
}
type Request = {
  id: string;
  task: ResourceTask;
  model: LocalModel;
  gpu: boolean;
  reply: (ok: boolean) => void;
};
export function blocked(req: Pick<Request, "model" | "task" | "gpu">, state: MachineSample) {
  const { model, task, gpu } = req;
  const policy = performanceModes[task.mode];
  const loading = task.phase === "load",
    moss = model.runtime === "moss";
  const ram =
    moss && !loading
      ? 11000
      : loading && model.runtime === "galtransl"
        ? Math.ceil((model.files[0]?.bytes ?? 0) / 2 ** 20)
        : 512;
  if (state.free < ram + policy.ram) return "可用内存不足，需 " + (ram + policy.ram) + " MiB";
  if (gpu && state.gpu && !(moss && loading)) {
    const need = moss
      ? 3072
      : loading
        ? model.runtime === "wd-tagger"
          ? 1024
          : model.translationProfile === "galtransl-v4"
            ? 3584
            : 1024
        : 256;
    if (state.gpu.free < need + policy.vram)
      return "可用显存不足，需 " + (need + policy.vram) + " MiB";
  }
  if (
    task.mode !== "full" &&
    ((state.cpu !== null && state.cpu >= 95) || (gpu && state.gpu && state.gpu.load >= 95))
  )
    return "电脑负载较高，等待空闲";
  return undefined;
}

// One permit per managed worker. Its own queue only asks for the head job.
export function createScheduler(read = resources, waitMs = 60000) {
  let active: Request | undefined;
  const blockedSince = new WeakMap<Request, number>();
  const waiting: Request[] = [];
  let checking = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function pump() {
    if (checking || active || !waiting.length) return;
    checking = true;
    try {
      const state = await read();
      for (const req of [...waiting]) {
        req.task.reason = blocked(req, state);
        if (req.task.reason) {
          const start = blockedSince.get(req) ?? Date.now();
          blockedSince.set(req, start);
          if (Date.now() - start < waitMs) continue;
        }
        waiting.splice(waiting.indexOf(req), 1);
        if (req.task.reason) {
          req.reply(false);
          continue;
        }
        active = req;
        req.task.since = Date.now();
        req.reply(true);
        break;
      }
    } finally {
      checking = false;
      if (!active && waiting.length) {
        clearTimeout(timer);
        timer = setTimeout(() => void pump(), 1500);
      }
    }
  }
  return {
    enqueue(req: Request) {
      if (active?.id === req.id || waiting.some((x) => x.id === req.id)) return;
      waiting.push(req);
      void pump();
    },
    release(id: string) {
      if (active?.id === id) active = undefined;
      const index = waiting.findIndex((x) => x.id === id);
      if (index >= 0) waiting.splice(index, 1);
      void pump();
    },
    step(id: string, step: number, steps: number) {
      if (active?.id === id && step >= 0 && step <= steps && steps > 0)
        Object.assign(active.task, { step, steps });
    },
    snapshot: () => ({
      active: active?.task,
      waiting: waiting.map((x) => ({ ...x.task, reason: x.task.reason ?? "等待其他模型完成" })),
    }),
  };
}
