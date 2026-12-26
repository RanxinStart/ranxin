import type { CacheEntry } from "@shared/cache";

// 会话和历史含不可再生的用户数据，只在当前页面统计字节数，不回传值。
const localUiCacheKeys = [
  "ranxin:v5:windows:1",
  "ranxin:job-history",
  "ranxin:v5:media-history:images:1",
  "ranxin:v5:media-history:video:1",
  "ranxin:v5:browser:recent-origins:1",
] as const;

export function localUiCacheEntry(source?: Pick<Storage, "getItem">) {
  let sizeBytes = 0;
  let count = 0;
  try {
    const storage = source ?? window.localStorage;
    const encoder = new TextEncoder();
    for (const key of localUiCacheKeys) {
      const value = storage.getItem(key);
      if (value === null) continue;
      sizeBytes += encoder.encode(key).length + encoder.encode(value).length;
      count++;
    }
    return { sizeBytes, count };
  } catch {
    return null;
  }
}

export function cacheStats(entries: readonly CacheEntry[]) {
  let sizeBytes = 0;
  let fileCount = 0;
  let pendingBytes = 0;
  let pendingCount = 0;
  let unavailable = 0;
  for (const entry of entries) {
    if (entry.unavailable) {
      unavailable++;
      continue;
    }
    sizeBytes += entry.sizeBytes;
    fileCount += entry.fileCount;
    if (entry.pendingRestart) {
      pendingBytes += entry.sizeBytes;
      pendingCount++;
    }
  }
  return { sizeBytes, fileCount, pendingBytes, pendingCount, unavailable };
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const text = unit === 0 ? String(Math.round(value)) : value.toFixed(1).replace(/\.0$/, "");
  return `${text} ${units[unit]}`;
}
