import { existsSync, lstatSync } from "node:fs";
import { createServer, type RequestListener, type Server } from "node:http";
import { join, resolve, sep } from "node:path";
import { DESKTOP_PORT, LOCAL_MODEL_PORTS } from "../../shared/ports.ts";
import { loadConfig, type WorkbenchConfig } from "./config.ts";
import { requestPort, setPublicPort } from "./desktop/port.ts";
import { AppError } from "./error.ts";
import { fileResult, jsonResult, sendResult, textResult } from "./http/response.ts";
import { frontendBuildRoutes } from "./lib/frontend-build.ts";
import { contentTypeOf } from "./lib/mime.ts";
import { runtimeVersionRoute } from "./lib/runtime-version.ts";
import { automationRoutes } from "./modules/automation/mod.ts";
import { baselineRoutes } from "./modules/baselines/mod.ts";
import { cacheRoutes } from "./modules/cache/mod.ts";
import { dependencyOverview } from "./modules/dependencies/service.ts";
import { fileRoutes } from "./modules/files/mod.ts";
import type { RevealFile } from "./modules/files/service.ts";
import { gitRoutes } from "./modules/git/mod.ts";
import { insightsRoutes } from "./modules/insights/mod.ts";
import { jobsRoutes } from "./modules/jobs/mod.ts";
import { localModelRoutes } from "./modules/local-models/mod.ts";
import { localSkillRoutes } from "./modules/local-skills/mod.ts";
import { localSkillSyncRoutes } from "./modules/local-skills/sync.ts";
import { mapRoutes } from "./modules/map/mod.ts";
import { onlineRoutes } from "./modules/online/mod.ts";
import { desktopModeRoutes } from "./modules/preferences/desktop-mode.ts";
import { preferenceRoutes } from "./modules/preferences/mod.ts";
import { promptTemplateRoutes } from "./modules/preferences/prompt-templates.ts";
import { projectRoutes } from "./modules/projects/mod.ts";
import type { RecycleFile } from "./modules/projects/recycle.ts";
import { referenceCaseRoutes } from "./modules/reference-cases/mod.ts";
import { registryRoutes } from "./modules/registry/mod.ts";
import { ruleRoutes } from "./modules/rules/mod.ts";
import { snapshotRoutes } from "./modules/snapshots/mod.ts";
import { yandeRoutes } from "./modules/yande/mod.ts";
import { createRouter, type Route } from "./router.ts";

const MODEL_CONNECTIONS = Object.values(LOCAL_MODEL_PORTS)
  .map((port) => `http://127.0.0.1:${port}`)
  .join(" ");
const APP_CSP =
  "default-src 'self'; img-src 'self' data: blob: https://assets.yande.re https://files.yande.re; " +
  "style-src 'self' 'unsafe-inline'; " +
  `script-src 'self'; connect-src 'self' ${MODEL_CONNECTIONS}; font-src 'self' data:; object-src 'none'; base-uri 'none'`;

function isInside(base: string, target: string): boolean {
  return target === base || target.startsWith(base + sep);
}

function staticResult(webDist: string, pathname: string, desktop: boolean) {
  const csp = desktop
    ? APP_CSP.replace("connect-src 'self' ", "connect-src 'self' http://ipc.localhost ")
    : APP_CSP;
  const indexFile = join(webDist, "index.html");
  if (!existsSync(indexFile)) {
    return textResult(
      "前端尚未构建。请运行 bun run build，或用 bun run dev 同时启动开发服务器。",
      503,
    );
  }
  let relative = "";
  try {
    relative = pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => decodeURIComponent(segment))
      .join("/");
  } catch {
    return textResult("Not found", 404);
  }
  if (relative) {
    const segments = relative.split("/");
    if (segments.some((segment) => segment === ".." || segment === ".")) {
      return textResult("Not found", 404);
    }
    const target = resolve(webDist, relative);
    if (isInside(resolve(webDist), target) && existsSync(target)) {
      const stat = lstatSync(target);
      if (stat.isFile() && !stat.isSymbolicLink()) {
        return fileResult(target, contentTypeOf(target), { "content-security-policy": csp });
      }
    }
    if (pathname.startsWith("/assets/")) {
      return textResult("Not found", 404);
    }
  }
  return fileResult(indexFile, "text/html; charset=utf-8", {
    "content-security-policy": csp,
  });
}

export interface WorkerBoundary {
  token: string;
  frozen: () => boolean;
  trackBusy: (check: () => boolean) => void;
  live: boolean;
}

function routesOf(
  config: WorkbenchConfig,
  signal: AbortSignal,
  reveal?: RevealFile,
  live = false,
  recycle?: RecycleFile,
  worker?: WorkerBoundary,
): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "health"],
      handler: () => jsonResult({ ok: true }),
    },
    runtimeVersionRoute(config, live, Date.now, !!worker),
    ...(worker && !live ? frontendBuildRoutes(config, signal) : []),
    ...preferenceRoutes(config),
    ...promptTemplateRoutes(config),
    ...desktopModeRoutes(config),
    ...baselineRoutes(config),
    ...projectRoutes(config, recycle),
    ...registryRoutes(config),
    {
      method: "GET",
      segments: ["api", "dependencies"],
      handler: () => jsonResult(dependencyOverview(config.repositoryRoot)),
    },
    ...mapRoutes(config),
    ...localSkillRoutes(config.root),
    ...referenceCaseRoutes(config.root),
    ...localSkillSyncRoutes(config.root, signal, undefined, undefined, worker?.trackBusy),
    ...gitRoutes(config),
    ...jobsRoutes(config, signal, worker?.trackBusy),
    ...onlineRoutes(signal),
    ...automationRoutes(config, signal, { trackBusy: worker?.trackBusy }),
    ...cacheRoutes(config),
    ...localModelRoutes(config.repositoryRoot, worker?.trackBusy, signal),
    ...insightsRoutes(config),
    ...ruleRoutes(config),
    ...snapshotRoutes(config),
    ...yandeRoutes(signal),
    ...fileRoutes(config, reveal),
  ];
}

export function createWorkbenchServer(
  config: WorkbenchConfig = loadConfig(),
  reveal?: RevealFile,
  livePage?: RequestListener,
  recycle?: RecycleFile,
  worker?: WorkerBoundary,
): Server {
  const lifetime = new AbortController();
  const router = createRouter(
    routesOf(config, lifetime.signal, reveal, worker?.live ?? !!livePage, recycle, worker),
  );
  let mutations = 0,
    transfers = 0;
  worker?.trackBusy(() => mutations > 0 || transfers > 0);
  const server = createServer(async (req, res) => {
    let mutation = false;
    try {
      if (worker) {
        if (req.headers["x-ranxin-internal"] !== worker.token)
          throw new AppError(403, "仅工作台入口可访问");
        delete req.headers["x-ranxin-internal"];
        setPublicPort(req, config.port);
        if (
          req.method === "GET" &&
          (req.url?.startsWith("/files/") || req.url?.startsWith("/api/yande/preview?"))
        ) {
          if (worker.frozen()) throw new AppError(503, "后端正在切换，请稍后重试");
          transfers++;
          let complete = false;
          const release = () => {
            if (!complete) {
              complete = true;
              transfers--;
            }
          };
          res.once("finish", release).once("close", release);
        }
        if (!["GET", "HEAD", "OPTIONS"].includes(req.method ?? "")) {
          if (worker.frozen()) throw new AppError(503, "后端正在切换，请稍后重试");
          mutation = true;
          mutations++;
        }
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (url.pathname.startsWith("/api/")) {
        if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host ?? "")) {
          throw new AppError(403, "仅接受工作台本地地址");
        }
        // 网页版没有 WebView2 过滤器。沙箱的 Origin 为 null，资源请求可能只带 Fetch Metadata。
        if (req.headers.origin === "null" || req.headers["sec-fetch-site"] === "cross-site") {
          throw new AppError(403, "预览和外部页面不能访问工作台接口");
        }
      }
      const head = req.method === "HEAD";
      const method = head ? "GET" : (req.method ?? "GET");
      const match = router.match(method, url.pathname);
      if (match) {
        const result = await match.handler({
          req,
          url,
          method,
          params: match.params,
          head,
        });
        sendResult(req, res, result);
        return;
      }
      if (
        method === "GET" &&
        !url.pathname.startsWith("/api/") &&
        !url.pathname.startsWith("/files/")
      ) {
        if (config.desktopProfileBase) res.setHeader("X-Frame-Options", "DENY");
        // 仅网页开发请求交给 Vite；API 和已登记文件仍由上面的工作台路由处理。
        if (livePage) {
          livePage(req, res);
          return;
        }
        sendResult(
          req,
          res,
          staticResult(config.webDist, url.pathname, requestPort(req) === DESKTOP_PORT),
        );
        return;
      }
      throw new AppError(404, "接口不存在");
    } catch (error) {
      const appError = error instanceof AppError ? error : new AppError(500, "服务器内部错误");
      if (!(error instanceof AppError)) {
        console.error(error);
      }
      if (!res.headersSent) {
        sendResult(
          req,
          res,
          jsonResult({ error: appError.message, details: appError.details }, appError.status),
        );
      } else {
        res.destroy();
      }
    } finally {
      if (mutation) mutations--;
    }
  });
  server.once("close", () => lifetime.abort());
  return server;
}
