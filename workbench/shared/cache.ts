export const desktopDataDirectory = "cc.ranxin.workbench";

// 只登记可重新生成的资源。站点的 Service Worker、离线数据与登录信息都保留。
export const webviewCacheSubdirs = [
  "Default/Cache",
  "Default/Code Cache",
  "Default/GPUCache",
  "Default/DawnGraphiteCache",
  "Default/DawnWebGPUCache",
  "GPUPersistentCache",
  "ShaderCache",
] as const;

export const cacheCatalog = {
  "automation-env": {
    name: "自动化环境标签",
    description: "移除上次使用的环境标签和旧版缓存文件，保留脚本、连接和执行记录。",
    location: ".local/automation/env-cache.json",
    clearMode: "immediate",
  },
  "skill-sync": {
    name: "技能同步包",
    description: "下次同步时会重新下载，不影响已安装的技能。",
    location: ".local/skill-sync-cache",
    clearMode: "immediate",
  },
  "archify-reports": {
    name: "Archify 分析报告",
    description: "移除原始报告和诊断快照，保留分析工具。需要时可重新运行分析。",
    location: ".local/archify",
    clearMode: "immediate",
  },
  "webview-main": {
    name: "工作台主窗口",
    description: "仅移除页面资源、代码和 GPU 缓存。",
    location: `%LOCALAPPDATA%/${desktopDataDirectory}/EBWebView`,
    clearMode: "restart",
  },
  "webview-browser": {
    name: "内置浏览器",
    description: "保留 Cookie、登录状态、离线站点数据和历史记录。",
    location: `%LOCALAPPDATA%/${desktopDataDirectory}/web-browser/EBWebView`,
    clearMode: "restart",
  },
} as const;

export type ServerCacheId = keyof typeof cacheCatalog;
export const serverCacheIds = Object.keys(cacheCatalog) as ServerCacheId[];
export type CacheClearMode = (typeof cacheCatalog)[ServerCacheId]["clearMode"];

export function isServerCacheId(value: unknown): value is ServerCacheId {
  return typeof value === "string" && Object.hasOwn(cacheCatalog, value);
}

export interface CacheEntry {
  id: ServerCacheId;
  scope: "server";
  name: string;
  description: string;
  location: string;
  sizeBytes: number;
  fileCount: number;
  clearMode: CacheClearMode;
  pendingRestart: boolean;
  unavailable: boolean;
}

export interface CacheOverview {
  repositoryRoot: string;
  entries: CacheEntry[];
  totalBytes: number;
  generatedAt: string;
}

export interface ClearCacheResult {
  overview: CacheOverview;
  cleared: ServerCacheId[];
  scheduled: ServerCacheId[];
  failed: ServerCacheId[];
}

export function cacheInstruction(entries: readonly CacheEntry[]) {
  const selected = entries.filter(
    (entry) => entry.fileCount > 0 && !entry.unavailable && !entry.pendingRestart,
  );
  const ids = [...new Set(selected.map((entry) => entry.id))];
  if (!ids.length || !ids.every(isServerCacheId)) return "";
  const deferred = ids.some((id) => cacheCatalog[id].clearMode === "restart")
    ? "WebView 只安排下次启动清理，不重启工作台。"
    : "";
  return `请仅清理以下工作台缓存。${deferred}\nbun workbench/scripts/cache.ts clear ${ids.join(" ")}`;
}
