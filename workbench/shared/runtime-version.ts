import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import type { BuildVersion } from "./runtime-version-types.ts";
export type { BuildVersion, RuntimeVersionReport } from "./runtime-version-types.ts";
export const runtimeMeta = "workbench-build";
const fingerprint = /^[0-9a-f]{64}$/;
export function parseBuildStamp(value: string): BuildVersion | null {
  const [source, builtAt, extra] = value.split("|");
  if (!source || !fingerprint.test(source) || !builtAt || extra !== undefined) return null;
  const time = Date.parse(builtAt);
  return Number.isFinite(time) && new Date(time).toISOString() === builtAt ? { source, builtAt } : null;
}

const inputs =
  /\.(?:ts|tsx|mts|cts|js|mjs|cjs|vue|css|scss|html|json|svg|png|webp|woff2?|ttf|ico|jpe?g|gif|lock)$/i;
const serverScripts = [
  "check-results.mts",
  "engineering.mts",
  "layout.mjs",
  "projects.js",
  "task-baselines.ts",
  "task-queue-client.mts",
  "task-queue.mts",
  "task-store.mts",
  "workbench-record-store.mts",
];
const budgetBytes = 32 * 1024 * 1024;

export function sourceFingerprint(
  root: string,
  repo: string,
  target: "frontend" | "backend",
): string | null {
  const hash = createHash("sha256");
  let bytes = 0;
  let count = 0;
  function visit(base: string, path: string, optional = false) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat && optional) return;
    if (!stat || stat.isSymbolicLink()) throw Error("unavailable version input");
    if (stat.isDirectory()) {
      for (const name of readdirSync(path).sort()) {
        if (name.startsWith(".") || name === "node_modules" || name === "dist") continue;
        const child = join(path, name);
        const childStat = lstatSync(child);
        if (childStat.isDirectory() || inputs.test(name)) visit(base, child);
      }
      return;
    }
    count++;
    bytes += stat.size;
    if (!stat.isFile() || count > 3000 || bytes > budgetBytes)
      throw Error("version input exceeds budget");
    const content = readFileSync(path);
    if (content.length !== stat.size) throw Error("version input changed");
    hash.update(relative(base, path).split(sep).join("/") + "\0" + stat.size + "\0");
    hash.update(content);
  }
  try {
    const files =
      target === "frontend"
        ? ["web/src", "web/index.html", "web/vite.config.ts", "web/package.json"]
        : ["server/src", "server/package.json"];
    for (const file of [...files, "shared", "package.json"]) visit(root, join(root, file));
    visit(root, join(root, "bun.lock"), true);
    if (target === "frontend") visit(root, join(root, "web/public"), true);
    else
      for (const file of serverScripts) {
        hash.update("repo\0");
        visit(repo, join(repo, "scripts", file));
      }
    return hash.digest("hex");
  } catch {
    return null;
  }
}
