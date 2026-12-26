import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { commandEnv, validCwd } from "../../../../../scripts/engineering.mts";
import { BUILTIN_PREVIEW_PORTS, WORKBENCH_RESERVED_PORTS } from "../../../../shared/ports.ts";
import { AppError } from "../../error.ts";

import type { Entry } from "./catalog.ts";

const ports = BUILTIN_PREVIEW_PORTS;
const bunRunner = fileURLToPath(new URL("./bun-runner.mjs", import.meta.url));
const runner = fileURLToPath(new URL("./dev-runner.mjs", import.meta.url));
function previewDir(root: string, dir: string) {
  if (!ports.has(dir)) return;
  try {
    const web = validCwd(root, dir + "/web");
    const manifest = join(web, "package.json");
    if (!lstatSync(manifest).isFile() || !lstatSync(join(web, "vite.config.ts")).isFile()) return;
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    if (pkg.scripts?.dev !== "vite" || !pkg.devDependencies?.vite) return;
    // Catalog workspaces may link Vite into the store or hoist it to root node_modules.
    const vite = realpathSync(createRequire(manifest).resolve("vite"));
    const rel = relative(realpathSync(root), vite);
    if (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel) && statSync(vite).isFile())
      return web;
  } catch {
    return;
  }
}
type Active = { instance: string; state: "starting" | "running" | "stopping"; close: () => void };
type Probe = (port: number) => Promise<{ busy: boolean }>;

export function devServices(
  root: string,
  probe: Probe,
  signal?: AbortSignal,
  registry?: { read: () => Entry[]; check: (row: Entry) => string },
) {
  const owned = new Map<string, Active>();
  const failed = new Map<string, string>();
  const events: { at: string; id: string; message: string }[] = [];
  let epoch = 0;
  function record(id: string, message: string) {
    events.unshift({ at: new Date().toISOString(), id, message });
    events.length = Math.min(events.length, 100);
  }
  signal?.addEventListener(
    "abort",
    () => {
      for (const item of owned.values()) item.close();
    },
    { once: true },
  );
  const entries = () => registry?.read() ?? [];
  async function status(eligible: string[], builtinOnly = false) {
    return Promise.all(
      [
        ...ports,
        ...entries()
          .filter((r) => r.kind !== "health")
          .map((r) => [r.id, r.port] as const),
      ]
        .filter(
          ([dir]) => (!builtinOnly || ports.has(dir)) && (eligible.includes(dir) || owned.has(dir)),
        )
        .map(async ([dir, port]) => {
          const { busy } = await probe(port);
          const item = owned.get(dir);
          const state =
            item?.state ??
            (busy
              ? "occupied"
              : ports.has(dir) && !previewDir(root, dir)
                ? "missing"
                : failed.has(dir)
                  ? "failed"
                  : "idle");
          return { dir, port, state, busy };
        }),
    );
  }
  function stop(dir: string) {
    const item = owned.get(dir);
    if (!item || item.state === "stopping") throw new AppError(409, "仅可停止本次工作台启动的服务");
    item.close();
  }
  async function start(dir: string, eligible: () => boolean) {
    const generation = epoch;
    const row = entries().find((r) => r.id === dir);
    const port = ports.get(dir) ?? row?.port;
    if (row?.kind === "watch" || row?.kind === "health") throw new AppError(400, "仅监测端口");
    if (!port || !eligible()) throw new AppError(400, "只允许已登记的服务");
    if (row && WORKBENCH_RESERVED_PORTS.includes(port))
      throw new AppError(409, "该服务的登记端口已由工作台保留，请改用其他端口");
    if ((await probe(port)).busy) throw new AppError(409, "本机端口已占用，未更改现有服务");
    if (generation !== epoch || signal?.aborted || owned.has(dir) || !eligible())
      throw new AppError(409, "服务正在运行或项目状态已变化");
    const cwd = row ? registry?.check(row) : previewDir(root, dir);
    if (!cwd) throw new AppError(409, "请检查前端 Vite 配置及本地依赖");
    const env = Object.fromEntries(
      Object.entries(commandEnv()).filter(([key]) =>
        /^(path|pathext|systemroot|windir|home|userprofile|temp|tmp|tmpdir|localappdata|appdata|lang)$/i.test(
          key,
        ),
      ),
    );
    const bun = row?.kind === "bun";
    if (bun && !process.versions.bun) throw new AppError(409, "工作台须由 Bun 运行");
    const ready = bun ? "RANXIN_READY_" + randomUUID() : "RANXIN_READY";
    const args = bun
      ? ["--no-install", "--no-env-file", bunRunner, String(port), cwd, row.entry, ready]
      : [runner, String(port), row?.kind ?? "vite", row?.entry ?? ""];
    const child = spawn(bun ? process.execPath : "node", args, {
      env,
      // Load the managed runner first, not a service directory's bunfig preloads.
      cwd: bun ? dirname(bunRunner) : cwd,
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    let forceStop: ReturnType<typeof setTimeout> | undefined;
    const item: Active = {
      state: "starting",
      instance: randomUUID(),
      close() {
        if (item.state === "stopping") return;
        clearTimeout(timeout);
        item.state = "stopping";
        record(dir, "正在停止");
        child.stdin.end("stop\n");
        if (bun) forceStop = setTimeout(() => child.kill("SIGKILL"), 3000);
      },
    };
    failed.delete(dir);
    owned.set(dir, item);
    record(dir, "正在启动");
    const timeout = setTimeout(() => {
      failed.set(dir, "启动超过 30 秒，请核对入口与监听端口");
      item.close();
    }, 30000);
    child.stdin.on("error", () => {
      /* Child may already have exited. */
    });
    let tail = "";
    child.stdout.on("data", (chunk: Buffer) => {
      const lines = (tail + chunk.toString()).split(/\r?\n/);
      tail = (lines.pop() ?? "").slice(-128);
      if (item.state === "starting" && lines.includes(ready)) {
        clearTimeout(timeout);
        item.state = "running";
        record(dir, "服务已就绪");
      }
    });
    function done() {
      clearTimeout(timeout);
      clearTimeout(forceStop);
      if (owned.get(dir) !== item) return;
      owned.delete(dir);
      if (item.state !== "stopping")
        failed.set(
          dir,
          item.state === "starting" ? "启动失败，请核对运行环境、入口与依赖" : "服务意外退出",
        );
      record(dir, failed.get(dir) ?? "已停止");
    }
    child.once("error", done);
    child.once("close", done);
  }
  return {
    start,
    stop,
    status,
    events,
    record,
    instance: (id: string) => owned.get(id)?.instance,
    issue: (id: string) => failed.get(id),
    active: () => Array.from(owned.keys()),
    stopAll() {
      epoch++;
      for (const item of owned.values()) item.close();
    },
  };
}
