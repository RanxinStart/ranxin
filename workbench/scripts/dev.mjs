import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { DESKTOP_PORT } from "../shared/ports.ts";
import { buildNative, checkDesktopPorts } from "./desktop.mjs";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const children = [];
let stopping = false;
const desktop = process.argv[2] === "--desktop";
const backendPort = Number(process.env.WORKBENCH_PORT ?? 4320);

function start(label, command, args, cwd) {
  const child = spawn(command, args, { cwd, stdio: "inherit", windowsHide: true });
  children.push(child);
  child.on("exit", (code) => stop(code ?? 0, child));
  child.on("error", (error) => {
    console.error(`[dev] ${label} 启动失败：${error.message}`);
    stop(1, child);
  });
}

function stop(code = 0, except) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child !== except) child.kill();
}

process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

async function ready() {
  const deadline = Date.now() + 30_000;
  while (!stopping && Date.now() < deadline) {
    try {
      const init = { signal: AbortSignal.timeout(500), redirect: "error" };
      const [vite, api] = await Promise.all([
        fetch("http://127.0.0.1:4311/@vite/client", init),
        fetch("http://127.0.0.1:4311/api/health", init),
      ]);
      const ready = vite.ok && vite.headers.get("content-type")?.includes("javascript");
      await vite.body?.cancel();
      if (ready && api.ok && (await api.json())?.ok === true) return true;
      await api.body?.cancel();
    } catch {
      // Vite 和代理后端的启动时间不一致，继续等就绪。
    }
    await delay(200);
  }
  return false;
}

async function main() {
  if (desktop) {
    if (
      !Number.isInteger(backendPort) ||
      backendPort < 1024 ||
      backendPort > 65535 ||
      backendPort === 4311 ||
      backendPort === DESKTOP_PORT
    )
      throw new Error(`桌面开发模式需要有效、且不同于 4311、${DESKTOP_PORT} 的后端端口`);
    await checkDesktopPorts(4311, backendPort);
    const executable = buildNative("debug");
    // 首次编译较久，启动前再检查一次，避免接管期间启动的服务。
    await checkDesktopPorts(4311, backendPort);
    start("server", process.execPath, ["--watch", "server/src/index.ts"], root);
    start(
      "web",
      process.execPath,
      [join(root, "node_modules", "vite", "bin", "vite.js")],
      join(root, "web"),
    );
    if (!(await ready())) {
      if (!stopping) throw new Error("等待工作台开发服务就绪超时");
      return;
    }
    if (!stopping) start("desktop", executable, [], root);
    return;
  }
  start("server", process.execPath, ["server/src/index.ts"], root);
  start("web", process.execPath, ["run", "dev"], join(root, "web"));
}
await main().catch((error) => {
  if (!stopping) {
    console.error(error.message);
    stop(1);
  }
});
