import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { DesktopMode } from "../../shared/desktop-mode-types.ts";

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
  desktopProfileBase?: string;
  desktopLaunch?: { base: string; mode: DesktopMode };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): WorkbenchConfig {
  const root = resolve(env.WORKBENCH_ROOT ?? defaultRoot);
  const repositoryRoot = resolve(sourceDir, "../../..");
  const port = Number(env.WORKBENCH_PORT ?? 4320);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("WORKBENCH_PORT 必须是 0-65535 之间的整数");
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
