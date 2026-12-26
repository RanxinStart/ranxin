import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import {
  type CacheEntry,
  type CacheOverview,
  type ClearCacheResult,
  cacheCatalog,
  desktopDataDirectory,
  isServerCacheId,
  type ServerCacheId,
  serverCacheIds,
  webviewCacheSubdirs,
} from "../../../../shared/cache.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { automationEnvCachePath, clearAutomationEnvCache } from "../automation/env-cache.ts";

type WebviewCacheId = "webview-main" | "webview-browser";
type Target = { path: string; kind: "directory" | "file" };

function unsafe(): never {
  throw new AppError(409, "缓存路径异常或包含链接，未清理该项");
}

function stat(path: string) {
  const info = lstatSync(path, { throwIfNoEntry: false });
  if (
    info &&
    (info.isSymbolicLink() || !(info.isDirectory() || (info.isFile() && info.nlink === 1)))
  )
    unsafe();
  return info;
}

// 逐级核验固定根目录至目标的所有组件，防止父目录被换成符号链接或 Windows 联接点。
function inspect(path: string, kind: Target["kind"]) {
  const parent = dirname(path);
  if (path !== parent && !inspect(parent, "directory")) return;
  const info = stat(path);
  if (info && info.isDirectory() !== (kind === "directory")) unsafe();
  return info;
}

function local(config: WorkbenchConfig, ...parts: string[]) {
  return resolve(config.root, ".local", ...parts);
}

function automationBase(config: WorkbenchConfig) {
  return config.automationBase ?? local(config, "automation");
}

function isWebview(id: ServerCacheId): id is WebviewCacheId {
  return cacheCatalog[id].clearMode === "restart";
}

// 安装目录和报告目录平级。只识别报告树和各分析范围的 findings.json。
function archifyTargets(config: WorkbenchConfig): Target[] {
  const root = local(config, "archify");
  const targets: Target[] = [{ path: join(root, "reports"), kind: "directory" }];
  if (!inspect(root, "directory")) return targets;
  function collect(dir: string, depth: number) {
    if (depth > 32) unsafe();
    for (const name of readdirSync(dir)) {
      if (!depth && (name === "reports" || /^archify-[0-9a-f]{16,64}$/i.test(name))) continue;
      const path = join(dir, name);
      const info = stat(path);
      if (info?.isDirectory()) collect(path, depth + 1);
      else if (depth && info?.isFile() && name === "findings.json")
        targets.push({ path, kind: "file" });
    }
  }
  collect(root, 0);
  return targets;
}

function targets(config: WorkbenchConfig, id: ServerCacheId): Target[] {
  switch (id) {
    case "automation-env":
      return [
        {
          path: automationEnvCachePath(automationBase(config)),
          kind: "file",
        },
      ];
    case "skill-sync":
      return [{ path: local(config, "skill-sync-cache"), kind: "directory" }];
    case "archify-reports":
      return archifyTargets(config);
    case "webview-main":
    case "webview-browser": {
      if (!config.desktopProfileBase) throw new AppError(400, "仅在正式桌面版可管理 WebView 缓存");
      const profile = resolve(
        config.desktopProfileBase,
        desktopDataDirectory,
        id === "webview-main" ? "EBWebView" : "web-browser/EBWebView",
      );
      return webviewCacheSubdirs.map((part) => ({ path: join(profile, part), kind: "directory" }));
    }
  }
}

function* files(target: Target, depth = 0): Generator<number> {
  if (depth > 64) unsafe();
  const info = inspect(target.path, target.kind);
  if (!info) return;
  if (info.isFile()) {
    yield info.size;
    return;
  }
  for (const name of readdirSync(target.path)) {
    const child = join(target.path, name);
    const entry = stat(child);
    if (entry?.isDirectory()) yield* files({ path: child, kind: "directory" }, depth + 1);
    else if (entry?.isFile()) yield entry.size;
  }
}

function pendingFile(config: WorkbenchConfig) {
  return local(config, "cache", "webview-pending.json");
}

function readPending(config: WorkbenchConfig): WebviewCacheId[] {
  const path = pendingFile(config);
  const info = inspect(path, "file");
  if (!info) return [];
  if (info.size <= 4096) {
    try {
      const value: unknown = JSON.parse(readFileSync(path, "utf8"));
      if (
        value &&
        typeof value === "object" &&
        "version" in value &&
        value.version === 1 &&
        "ids" in value &&
        Array.isArray(value.ids) &&
        value.ids.every((id): id is WebviewCacheId => isServerCacheId(id) && isWebview(id))
      ) {
        return [...new Set(value.ids)];
      }
    } catch {
      // 无效标记不覆盖，也不据此执行清理。
    }
  }
  throw new AppError(409, "WebView 清理标记无效，未覆盖");
}

function ensureMetadata(config: WorkbenchConfig) {
  const directory = local(config, "cache");
  if (!inspect(directory, "directory")) mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (!inspect(directory, "directory")) unsafe();
}

function writePending(config: WorkbenchConfig, ids: readonly WebviewCacheId[]) {
  const path = pendingFile(config);
  const exists = inspect(path, "file");
  if (!ids.length) {
    if (exists) unlinkSync(path);
    return;
  }
  ensureMetadata(config);
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify({ version: 1, ids }), {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

function audit(
  config: WorkbenchConfig,
  phase: "request" | "schedule" | "cleared" | "failed",
  ids: readonly ServerCacheId[],
) {
  if (!ids.length) return;
  try {
    ensureMetadata(config);
    const path = local(config, "cache", "actions.jsonl");
    inspect(path, "file");
    appendFileSync(path, `${JSON.stringify({ at: new Date().toISOString(), phase, ids })}\n`, {
      mode: 0o600,
    });
  } catch {
    throw new AppError(500, "无法记录缓存操作，请核对工作台目录");
  }
}

async function describe(config: WorkbenchConfig, id: ServerCacheId): Promise<CacheEntry> {
  const entry: CacheEntry = {
    id,
    scope: "server",
    ...cacheCatalog[id],
    pendingRestart: false,
    unavailable: false,
    fileCount: 0,
    sizeBytes: 0,
  };
  try {
    if (isWebview(id)) entry.pendingRestart = readPending(config).includes(id);
    for (const target of targets(config, id)) {
      for (const size of files(target)) {
        entry.sizeBytes += size;
        // 大型 WebView 缓存分批扫描，避免连续占用本地服务线程。
        if (++entry.fileCount % 128 === 0) await setImmediate();
      }
    }
  } catch {
    entry.unavailable = true;
    entry.fileCount = entry.sizeBytes = 0;
  }
  return entry;
}

export async function cacheOverview(config: WorkbenchConfig): Promise<CacheOverview> {
  const available = serverCacheIds.filter((id) => config.desktopProfileBase || !isWebview(id));
  const entries = await Promise.all(available.map((id) => describe(config, id)));
  return {
    repositoryRoot: config.repositoryRoot,
    entries,
    totalBytes: entries.reduce((sum, entry) => sum + entry.sizeBytes, 0),
    generatedAt: new Date().toISOString(),
  };
}

function checkedTargets(config: WorkbenchConfig, id: ServerCacheId) {
  const paths = targets(config, id);
  for (const path of paths) {
    for (const _size of files(path)) {
      // 必须先检查整个范围，包括嵌套目录，才能移除缓存。
    }
  }
  return paths;
}

function removeChecked(paths: Target[]) {
  for (const { path, kind } of paths) {
    if (!inspect(path, kind)) continue;
    if (kind === "directory") rmSync(path, { recursive: true });
    else unlinkSync(path);
  }
}

export async function clearServerCache(
  config: WorkbenchConfig,
  ids: readonly unknown[],
): Promise<ClearCacheResult> {
  if (!ids.length || !ids.every(isServerCacheId)) throw new AppError(400, "请选择有效的缓存项");
  const selected = [...new Set(ids)];
  const scheduled = selected.filter(isWebview);
  const pending = scheduled.length ? readPending(config) : [];
  // 无效范围或链接在任意一项删除前拒绝，桌面重启时再核验一次。
  const plans = selected.map((id) => ({ id, paths: checkedTargets(config, id) }));
  audit(config, "request", selected);
  if (scheduled.length) {
    writePending(config, [...new Set([...pending, ...scheduled])]);
    audit(config, "schedule", scheduled);
  }
  const cleared: ServerCacheId[] = [];
  const failed: ServerCacheId[] = [];
  for (const plan of plans) {
    if (isWebview(plan.id)) continue;
    try {
      if (plan.id === "automation-env") clearAutomationEnvCache(automationBase(config));
      else removeChecked(plan.paths);
      cleared.push(plan.id);
    } catch {
      failed.push(plan.id);
    }
  }
  audit(config, "cleared", cleared);
  audit(config, "failed", failed);
  return { overview: await cacheOverview(config), cleared, scheduled, failed };
}

// 只在正式桌面版创建首个窗口前运行，失败的项保留到下次启动。
export function runPendingWebviewCacheCleanup(config: WorkbenchConfig) {
  const cleared: WebviewCacheId[] = [];
  const failed: WebviewCacheId[] = [];
  if (!config.desktopProfileBase) return { cleared, failed };
  const pending = readPending(config);
  if (!pending.length) return { cleared, failed };
  audit(config, "request", pending);
  for (const id of pending) {
    try {
      removeChecked(checkedTargets(config, id));
      cleared.push(id);
    } catch {
      failed.push(id);
    }
  }
  writePending(config, failed);
  audit(config, "cleared", cleared);
  audit(config, "failed", failed);
  return { cleared, failed };
}
