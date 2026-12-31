import { execFile } from "node:child_process";
import { cpus, freemem, loadavg, totalmem, uptime } from "node:os";
import { promisify } from "node:util";
import {
  type LocalModel,
  type MachineSample,
  performanceModes,
  type ResourceTask,
} from "../../../../shared/local-models.ts";

function cpuTicks() {
  return cpus().map(({ model, times }) => ({
    model,
    idle: times.idle,
    total: Object.values(times).reduce((sum, ticks) => sum + ticks, 0),
  }));
}
let previous = cpuTicks();
type CpuTicks = ReturnType<typeof cpuTicks>[number];

function cpuLoad(now: Pick<CpuTicks, "idle" | "total">, before?: Pick<CpuTicks, "idle" | "total">) {
  if (!before) return null;
  const total = now.total - before.total;
  const idle = now.idle - before.idle;
  return total > 0 && idle >= 0 && idle <= total ? Math.round(100 * (1 - idle / total)) : null;
}

function sumCpuTicks(list: CpuTicks[]) {
  return list.reduce(
    (sum, core) => ({ idle: sum.idle + core.idle, total: sum.total + core.total }),
    { idle: 0, total: 0 },
  );
}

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
export function parseGpus(raw: string): NonNullable<MachineSample["gpus"]> {
  const readNumber = (value?: string) => (value && Number.isFinite(+value) ? +value : null);
  return raw
    .trim()
    .split(/\r?\n/)
    .flatMap((line) => {
      const [id, name, load, memory, free, power, temp, fan, clock, memoryActivity] =
        line.split(/,\s*/);
      const index = readNumber(id);
      const gpu = parseGpu([name, load, memory, free, power, temp].join(", "));
      if (index === null || !Number.isInteger(index) || index < 0 || !gpu) return [];
      return [
        {
          ...gpu,
          index,
          fan: readNumber(fan),
          clock: readNumber(clock),
          memoryActivity: readNumber(memoryActivity),
        },
      ];
    });
}

async function sample(): Promise<MachineSample> {
  let gpus: NonNullable<MachineSample["gpus"]> = [];
  try {
    const { stdout } = await promisify(execFile)(
      "nvidia-smi",
      [
        "--query-gpu=index,name,utilization.gpu,memory.total,memory.free,power.draw,temperature.gpu,fan.speed,clocks.gr,utilization.memory",
        "--format=csv,noheader,nounits",
      ],
      { windowsHide: true, timeout: 2500 },
    );
    gpus = parseGpus(stdout);
  } catch {
    /* CPU-only machines may not have NVIDIA drivers. */
  }
  const now = cpuTicks();
  const cpu =
    now.length === previous.length ? cpuLoad(sumCpuTicks(now), sumCpuTicks(previous)) : null;
  const loads = now.map((core, index) => cpuLoad(core, previous[index]));
  previous = now;
  return {
    at: Date.now(),
    cpu,
    cores: now.length,
    cpuDetails: {
      model: now[0]?.model ?? "",
      loads,
      uptime: uptime(),
      loadAverage: process.platform === "win32" ? null : loadavg(),
    },
    ram: Math.floor(totalmem() / 2 ** 20),
    free: Math.floor(freemem() / 2 ** 20),
    gpu: gpus.find(({ index }) => index === 0) ?? null,
    gpus,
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
