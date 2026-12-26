import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesktopMode } from "../../shared/desktop-mode-types.ts";
import {
  DEV_API_PORT,
  isWorkbenchBackendPort,
  MAX_WORKBENCH_PORT,
  MIN_WORKBENCH_PORT,
} from "../../shared/ports.ts";

const sourceDir = dirname(fileURLToPath(import.meta.url));
const defaultRoot = resolve(sourceDir, "../..");

export interface WorkbenchConfig {
  root: string;
  repositoryRoot: string;
  rulesRoot: string;
  host: string;
  port: number;
  webDist: string;
  servicesBase?: string;
  automationBase?: string;
  desktopProfileBase?: string;
  desktopLaunch?: { base: string; mode: DesktopMode };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkbenchConfig {
  const root = resolve(env.WORKBENCH_ROOT ?? defaultRoot);
  const repositoryRoot = resolve(sourceDir, "../../..");
  const port = Number(env.WORKBENCH_PORT ?? DEV_API_PORT);
  // 0 只用于隔离验证，由系统分配临时端口。
  if (env.WORKBENCH_PORT !== "0" && !isWorkbenchBackendPort(port)) {
    throw new Error(
      `WORKBENCH_PORT 必须在 ${MIN_WORKBENCH_PORT}–${MAX_WORKBENCH_PORT} 内，且不能与开发前端或内置预览冲突`,
    );
  }
  const host = env.WORKBENCH_HOST ?? "127.0.0.1";
  if (host !== "127.0.0.1") {
    throw new Error("工作台只允许绑定 127.0.0.1");
  }
  return {
    root,
    repositoryRoot,
    rulesRoot: resolve(repositoryRoot, "docs/rules"),
    host,
    port,
    webDist: resolve(env.WORKBENCH_WEB_DIST ?? resolve(root, "web/dist")),
  };
}
