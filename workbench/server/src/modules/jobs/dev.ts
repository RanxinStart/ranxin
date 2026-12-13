import { spawn } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { commandEnv, validCwd } from "../../../../../scripts/engineering.mts";
import { AppError } from "../../error.ts";

const ports = new Map([
  ["apps/ranxin-tools", 4531],
  ["apps/ranxin-view", 4532],
  ["apps/ranxin-control", 4533],
  ["apps/ranxin-agent-memory", 4534],
  ["apps/ranxin-skill", 4535],
  ["infra/ranxin-data", 4536],
]);
const runner = fileURLToPath(new URL("./dev-runner.mjs", import.meta.url));
function previewDir(root: string, dir: string) {
  if (!ports.has(dir)) return;
  try {
    const web = validCwd(root, dir + "/web");
    const manifest = join(web, "package.json");
    if (!lstatSync(manifest).isFile() || !lstatSync(join(web, "vite.config.ts")).isFile()) return;
    const pkg = JSON.parse(readFileSync(manifest, "utf8"));
    if (pkg.scripts?.dev !== "vite" || !pkg.devDependencies?.vite) return;
    const vite = validCwd(web, "node_modules/vite/dist/node");
    if (lstatSync(join(vite, "index.js")).isFile()) return web;
  } catch {
    return;
  }
}
type Active = { state: "starting" | "running" | "stopping"; close: () => void };
type Probe = (port: number) => Promise<{ busy: boolean }>;
export function devServices(root: string, probe: Probe, signal?: AbortSignal) {
  const owned = new Map<string, Active>();
  const failed = new Set<string>();
  signal?.addEventListener(
    "abort",
    () => {
      for (const item of owned.values()) item.close();
    },
    { once: true },
  );
  async function status(eligible: string[]) {
    return Promise.all(
      [...ports]
        .filter(([dir]) => eligible.includes(dir) || owned.has(dir))
        .map(async ([dir, port]) => {
          const { busy } = await probe(port);
          const item = owned.get(dir);
          const state =
            item?.state ??
            (busy
              ? "occupied"
              : !previewDir(root, dir)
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
    const port = ports.get(dir);
    if (!port || !eligible()) throw new AppError(400, "只允许已登记的内置 Vite 前端");
    if ((await probe(port)).busy) throw new AppError(409, "本机端口已占用，未更改现有服务");
    if (signal?.aborted || owned.has(dir) || !eligible())
      throw new AppError(409, "服务正在运行或项目状态已变化");
    const cwd = previewDir(root, dir);
    if (!cwd) throw new AppError(409, "请检查前端 Vite 配置及本地依赖");
    const env = Object.fromEntries(
      Object.entries(commandEnv()).filter(([key]) =>
        /^(path|pathext|systemroot|windir|home|userprofile|temp|tmp|tmpdir|localappdata|appdata|lang)$/i.test(
          key,
        ),
      ),
    );
    const child = spawn("node", [runner, String(port)], {
      env,
      cwd,
      shell: false,
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const item: Active = {
      state: "starting",
      close() {
        if (item.state === "stopping") return;
        item.state = "stopping";
        child.stdin.end("stop\n");
      },
    };
    failed.delete(dir);
    owned.set(dir, item);
    const timeout = setTimeout(() => {
      failed.add(dir);
      item.close();
    }, 30000);
    child.stdin.on("error", () => {
      /* Child may already have exited. */
    });
    let tail = "";
    child.stdout.on("data", (chunk: Buffer) => {
      const lines = (tail + chunk.toString()).split(/\r?\n/);
      tail = (lines.pop() ?? "").slice(-128);
      if (item.state === "starting" && lines.includes("RANXIN_READY")) {
        clearTimeout(timeout);
        item.state = "running";
      }
    });
    function done() {
      clearTimeout(timeout);
      if (owned.get(dir) !== item) return;
      owned.delete(dir);
      if (item.state !== "stopping") failed.add(dir);
    }
    child.once("error", done);
    child.once("close", done);
  }
  return { start, stop, status };
}
