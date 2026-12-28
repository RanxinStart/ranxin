import { join } from "node:path";
import type { ViteDevServer } from "vite";
import { DESKTOP_PORT } from "../../shared/ports.ts";
import { createWorkbenchServer } from "./app.ts";
import { loadConfig } from "./config.ts";
import { runPendingWebviewCacheCleanup } from "./modules/cache/service.ts";

const config = loadConfig();
const desktop = process.argv.includes("--desktop");
const live = desktop && process.env.WORKBENCH_DESKTOP_MODE === "live";
const launchBase = process.env.WORKBENCH_DESKTOP_LAUNCH_ROOT;
if (
  desktop &&
  config.port === DESKTOP_PORT &&
  (live || process.env.WORKBENCH_DESKTOP_MODE === "built") &&
  launchBase
) {
  config.desktopLaunch = { base: launchBase, mode: live ? "live" : "built" };
}
// 仅正式桌面启动链（含其 live 模式）接入本机偏好，普通开发和独立服务不读取用户目录。
const local = process.env.LOCALAPPDATA;
if (
  desktop &&
  config.port === DESKTOP_PORT &&
  (live || process.env.WORKBENCH_DESKTOP_MODE === "built") &&
  process.platform === "win32" &&
  local &&
  /^[a-z]:[\\/]/i.test(local)
) {
  config.desktopProfileBase = local;
}
// 主窗口由 Tauri 在本服务就绪后创建；此时执行上次安排的 WebView2 资源缓存清理。
if (config.desktopProfileBase) {
  try {
    runPendingWebviewCacheCleanup(config);
  } catch (error) {
    console.warn("[workbench] 清理待处理的 WebView 缓存失败", error);
  }
}
let vite: ViteDevServer | undefined;
// 固定入口和前端 HMR 不跟业务进程一起退出；独立服务保持原来的启动方式。
const server = config.desktopLaunch
  ? await (await import("./desktop/gateway.ts")).desktopGateway(
      config,
      live ? (req, res) => vite?.middlewares(req, res) : undefined,
    )
  : createWorkbenchServer(
      config,
      undefined,
      live ? (req, res) => vite?.middlewares(req, res) : undefined,
    );

// 正式桌面只由父进程启动。管道随主窗关闭或进程异常退出而断开，不按端口终止进程。
if (desktop) {
  const stop = () => {
    void vite?.close();
    server.close();
    server.closeAllConnections();
    process.stdin.pause();
  };
  process.stdin.once("end", stop).once("error", stop).resume();
}

if (live) {
  // 在同一进程和同一本机端口运行 API、页面与 HMR，避免代理接管已有服务。
  const { createServer } = await import("vite");
  const web = join(config.root, "web");
  vite = await createServer({
    root: web,
    envFile: false,
    logLevel: "error",
    server: {
      host: config.host,
      port: config.port,
      middlewareMode: true,
      ws: { server, host: config.host, clientPort: config.port },
      cors: false,
      fs: {
        strict: true,
        allow: [web, join(config.root, "shared"), join(config.root, "node_modules")],
      },
    },
  });
}

server.listen(config.port, config.host, async () => {
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  if (desktop) {
    const origin = `http://${config.host}:${port}`;
    const options = { redirect: "error", signal: AbortSignal.timeout(5000) } as const;
    const health = await fetch(`${origin}/api/health`, options);
    const home = await fetch(origin, options);
    if (
      !health.ok ||
      (await health.text()) !== '{"ok":true}' ||
      !home.ok ||
      !(await home.text()).includes('id="app"')
    ) {
      throw new Error("工作台桌面启动自检未通过");
    }
    console.log(`WORKBENCH_READY ${origin}`);
    return;
  }
  console.log(`[workbench] 工作台已启动: http://${config.host}:${port}`);
  console.log(`[workbench] 工作区: ${config.root}`);
});
