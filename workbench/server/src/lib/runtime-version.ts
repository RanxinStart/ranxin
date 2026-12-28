import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DESKTOP_PORT } from "../../../shared/ports.ts";
import {
  parseBuildStamp,
  type RuntimeVersionReport,
  runtimeMeta,
  sourceFingerprint,
} from "../../../shared/runtime-version.ts";
import type { WorkbenchConfig } from "../config.ts";
import { jsonResult } from "../http/response.ts";
import type { Route } from "../router.ts";

export function builtFrontend(dist: string) {
  try {
    const path = join(dist, "index.html");
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > 65536) return null;
    const raw = readFileSync(path, "utf8");
    const marker = raw.match(
      new RegExp('<meta name="' + runtimeMeta + '" content="([^"]+)"\\s*/?>'),
    );
    const entry = raw.match(/<script\s+type="module"[^>]*\bsrc="\/assets\/([\w.-]+\.js)"/);
    if (!marker?.[1] || !entry?.[1] || !lstatSync(join(dist, "assets", entry[1])).isFile())
      return null;
    return parseBuildStamp(marker[1]);
  } catch {
    return null;
  }
}

export function runtimeVersionRoute(
  config: WorkbenchConfig,
  live: boolean,
  now = Date.now,
  restartable = false,
): Route {
  const mode = live ? "live" : config.port === DESKTOP_PORT ? "desktop" : "standalone";
  const source = (target: "frontend" | "backend") =>
    sourceFingerprint(config.root, config.repositoryRoot, target);
  const boot = config.root === join(config.repositoryRoot, "workbench") ? source("backend") : null;
  const backendRunning = boot ? { source: boot, startedAt: new Date(now()).toISOString() } : null;
  let last: { at: number; report: RuntimeVersionReport } | undefined;
  return {
    method: "GET",
    segments: ["api", "runtime-version"],
    handler(ctx) {
      const at = now();
      if (
        ctx?.url?.searchParams.get("fresh") === "1" ||
        !last ||
        at - last.at >= 5_000 ||
        at < last.at
      ) {
        last = {
          at,
          report: {
            mode,
            ...(restartable ? { restartable: true } : {}),
            frontendBuilt: live ? null : builtFrontend(config.webDist),
            frontendSource: live || !boot ? null : source("frontend"),
            backendRunning,
            backendSource: boot ? source("backend") : null,
          },
        };
      }
      return jsonResult(last.report);
    },
  };
}
