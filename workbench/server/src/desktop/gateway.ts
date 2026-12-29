import { type ChildProcess, fork } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type RequestListener,
  request,
  type ServerResponse,
} from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESKTOP_WORKER_PORTS } from "../../../shared/desktop-entry-ports.ts";
import type { WorkbenchConfig } from "../config.ts";

type Reply = { kind: string; port?: number };
type Backend = { child: ChildProcess; port: number; token: string };
const entry = fileURLToPath(new URL("./worker.ts", import.meta.url));
const control = "/api/desktop/restart-backend";
const internal = "x-ranxin-internal";

function hostVersion(root: string, live: boolean) {
  const files = [
    "server/src/index.ts",
    "server/src/config.ts",
    "server/src/desktop/gateway.ts",
    "scripts/desktop.mjs",
    "shared/desktop-entry-ports.ts",
    "shared/desktop-profile.ts",
    "shared/desktop-mode-types.ts",
  ];
  try {
    const h = createHash("sha256");
    for (const path of files) h.update(path).update(readFileSync(join(root, path)));
    // 业务依赖和业务端口由新 Bun worker 重新加载，不能让整个工作区 lock 阻断热更新。
    // Live 的 Vite 工具链保留在固定入口中；仅跟踪实际安装的工具链实例。
    if (live) {
      for (const name of ["vite", "@vitejs/plugin-vue", "@tailwindcss/vite"]) {
        const manifest = join(root, "node_modules", name, "package.json");
        h.update(realpathSync(manifest)).update(readFileSync(manifest));
      }
    }
    return h.digest("hex");
  } catch {
    return null;
  }
}
function exchange(
  child: ChildProcess,
  message: object,
  expected: string[],
  timeout = 15000,
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const clean = () => {
      clearTimeout(timer);
      child.off("message", receive);
      child.off("exit", failed);
      child.off("error", failed);
    };
    const failed = () => {
      clean();
      reject(Error("后端未就绪"));
    };
    const receive = (r: Reply) => {
      if (r && expected.includes(r.kind)) {
        clean();
        resolve(r);
      }
    };
    const timer = setTimeout(failed, timeout);
    child.on("message", receive).once("exit", failed).once("error", failed);
    if (!child.connected) failed();
    else
      child.send(message, (err) => {
        if (err) failed();
      });
  });
}
function notify(child: ChildProcess, kind: string) {
  if (child.connected) child.send({ kind }, () => {});
}
function retire(backend: Backend) {
  if (backend.child.exitCode !== null || backend.child.signalCode !== null) return;
  notify(backend.child, "stop");
  // 仅限这个入口自己创建的进程；永不按端口或进程名结束程序。
  const timer = setTimeout(() => {
    if (backend.child.exitCode === null) backend.child.kill();
  }, 3500);
  timer.unref();
  backend.child.once("exit", () => clearTimeout(timer));
}
async function start(config: WorkbenchConfig, live: boolean): Promise<Backend> {
  const child = fork(entry, [], {
    execPath: process.execPath,
    execArgv: ["--no-install", "--no-env-file"],
    stdio: ["ignore", "ignore", "ignore", "ipc"],
    windowsHide: true,
  });
  child.on("error", () => {});
  const token = randomBytes(32).toString("hex");
  try {
    const { port } = await exchange(child, { kind: "start", config, live, token }, ["ready"]);
    if (!port || !(DESKTOP_WORKER_PORTS as readonly number[]).includes(port))
      throw Error("后端端口无效");
    const health = await fetch("http://127.0.0.1:" + port + "/api/health", {
      headers: { [internal]: token },
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });
    if (!health.ok || (await health.text()) !== '{"ok":true}') throw Error("后端自检未通过");
    return { child, port, token };
  } catch (e) {
    child.kill();
    throw e;
  }
}
function json(res: ServerResponse, status: number, body: object) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}
function filtered(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  const out = { ...headers };
  const hop = String(out.connection ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  for (const k of [
    ...hop,
    "connection",
    "keep-alive",
    "proxy-connection",
    "transfer-encoding",
    "upgrade",
    "te",
    "trailer",
    internal,
  ])
    delete out[k];
  return out;
}

export function forwardBusiness(
  req: IncomingMessage,
  res: ServerResponse,
  backend: Pick<Backend, "token" | "port">,
) {
  const headers = filtered(req.headers);
  headers[internal] = backend.token;
  const upstream = request(
    {
      hostname: "127.0.0.1",
      port: backend.port,
      path: req.url,
      method: req.method,
      headers,
      agent: false,
    },
    (incoming) => {
      res.writeHead(incoming.statusCode ?? 502, filtered(incoming.headers));
      res.flushHeaders();
      incoming.on("error", () => res.destroy());
      incoming.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) json(res, 503, { error: "后端暂不可用" });
    else res.destroy();
  });
  res.on("close", () => {
    if (!res.writableFinished) upstream.destroy();
  });
  req.on("error", () => upstream.destroy());
  req.pipe(upstream);
}

export async function desktopGateway(config: WorkbenchConfig, livePage?: RequestListener) {
  let backend = await start(config, !!livePage);
  const originalHost = hostVersion(config.root, !!livePage);
  let switching = false,
    closed = false;
  const server = createServer(async (req, res) => {
    let path: string;
    try {
      path = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    } catch {
      return json(res, 400, { error: "请求地址无效" });
    }
    if (path === "/api/desktop/backend-status" && req.method === "GET") {
      if (
        req.headers.host !== "127.0.0.1:" + req.socket.localPort ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.headers["sec-fetch-dest"] !== "empty"
      )
        return json(res, 403, { error: "仅工作台可以查看后端状态" });
      return json(res, 200, { restartable: true, available: backend.child.connected, switching });
    }
    if (path === control) {
      const host = "127.0.0.1:" + req.socket.localPort;
      if (req.method !== "POST") return json(res, 405, { error: "仅接受 POST" });
      if (
        req.headers.host !== host ||
        req.headers.origin !== "http://" + host ||
        req.headers["sec-fetch-site"] !== "same-origin" ||
        req.headers["sec-fetch-dest"] !== "empty" ||
        req.headers["x-ranxin-action"] !== "restart-backend"
      )
        return json(res, 403, { error: "仅工作台设置可以重启后端" });
      if (
        req.url !== control ||
        req.headers["transfer-encoding"] ||
        Number(req.headers["content-length"] ?? 0) !== 0
      )
        return json(res, 400, { error: "重启不接受参数、路径或命令" });
      if (switching) return json(res, 409, { error: "后端正在切换" });
      if (!originalHost || hostVersion(config.root, !!livePage) !== originalHost)
        return json(res, 409, { error: "桌面固定入口或 Live 工具链已变更，请保存后重开工作台" });
      switching = true;
      const old = backend;
      try {
        if (
          old.child.connected &&
          (await exchange(old.child, { kind: "reserve" }, ["reserved", "busy"], 3000)).kind ===
            "busy"
        )
          return json(res, 409, { error: "有脚本、托管服务、文件传输或写操作在进行，未重启" });
        const next = await start(config, !!livePage);
        if (closed) {
          retire(next);
          return;
        }
        backend = next;
        retire(old);
        json(res, 200, { ok: true });
      } catch {
        notify(old.child, "resume");
        json(res, 503, { error: "新版后端未就绪，未切换。请检查代码后重试" });
      } finally {
        switching = false;
      }
      return;
    }
    if (
      livePage &&
      req.method === "GET" &&
      !path.startsWith("/api/") &&
      !path.startsWith("/files/")
    ) {
      if (config.desktopProfileBase) res.setHeader("X-Frame-Options", "DENY");
      livePage(req, res);
      return;
    }
    if (!backend.child.connected)
      return json(res, 503, { error: "后端已离线，请在设置中重新启动" });
    if (switching && !["GET", "HEAD", "OPTIONS"].includes(req.method ?? ""))
      return json(res, 503, { error: "后端正在切换，请稍后重试" });
    forwardBusiness(req, res, backend);
  });
  server.once("close", () => {
    closed = true;
    retire(backend);
  });
  return server;
}
