import { expect, test } from "bun:test";
import {
  type CacheEntry,
  cacheCatalog,
  cacheInstruction,
  type ServerCacheId,
} from "../../shared/cache";
import { cacheStats, formatByteSize, localUiCacheEntry } from "../src/lib/cache";

function entry(id: ServerCacheId, overrides: Partial<CacheEntry> = {}): CacheEntry {
  return {
    id,
    ...cacheCatalog[id],
    scope: "server",
    sizeBytes: 512,
    fileCount: 1,
    pendingRestart: false,
    unavailable: false,
    ...overrides,
  };
}

test("全局与分组清理只复制明确、有数据且未排期的缓存 ID", () => {
  const entries = [
    entry("automation-env"),
    entry("skill-sync", { unavailable: true }),
    entry("archify-reports", { sizeBytes: 0, fileCount: 0 }),
    entry("webview-browser", { pendingRestart: true }),
    entry("webview-main"),
  ];
  expect(cacheStats(entries)).toEqual({
    sizeBytes: 1536,
    fileCount: 3,
    pendingBytes: 512,
    pendingCount: 1,
    unavailable: 1,
  });
  expect(cacheInstruction(entries).split("\n").at(-1)).toBe(
    "bun workbench/scripts/cache.ts clear automation-env webview-main",
  );
  expect(cacheInstruction(entries.filter((e) => e.clearMode === "restart"))).toEndWith(
    "clear webview-main",
  );
  expect(cacheInstruction([entry("skill-sync"), entry("skill-sync")])).toEndWith(
    "clear skill-sync",
  );
  expect(cacheInstruction([entry("automation-env", { fileCount: 0 })])).toBe("");
  expect(cacheInstruction([entry("automation-env", { id: "path" as ServerCacheId })])).toBe("");
  expect(formatByteSize(1536)).toBe("1.5 KB");
});

test("本机历史只统计已登记的键且不进入清理指令", () => {
  const records = new Map([
    ["ranxin:job-history", "工作记录"],
    ["ranxin:theme", "dark"],
  ]);
  const reads: string[] = [];
  const stats = localUiCacheEntry({
    getItem(key) {
      reads.push(key);
      return records.get(key) ?? null;
    },
  });
  expect(stats).toEqual({
    count: 1,
    sizeBytes: new TextEncoder().encode("ranxin:job-history工作记录").length,
  });
  expect(reads).not.toContain("ranxin:theme");
  expect(
    localUiCacheEntry({
      getItem() {
        throw new Error("unavailable");
      },
    }),
  ).toBeNull();
});
