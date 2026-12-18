import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { list, remove } from "../../workbench/server/src/modules/baselines/service.ts";
import { listCheckResults, saveCheckResult } from "../check-results.mts";
import { migrateWorkbenchRecords } from "../migrate-workbench-records.ts";
import { withLocalRecords } from "../workbench-record-store.mts";

test("the record store preserves legacy bytes, drives checks and baselines, and is not repopulated on rerun", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-records-"));
  try {
    const dir = join(root, "workbench", ".local", "workspace");
    const path = join(dir, "sample.baseline.json");
    mkdirSync(dir, { recursive: true });
    const contents = JSON.stringify({
      at: "2026-01-02T03:04:05.000Z",
      head: "a".repeat(40),
      files: { "sample.ts": "x" },
    });
    writeFileSync(path, contents);
    const result = {
      source: "baseline" as const,
      origin: "local" as const,
      status: "no-changes" as const,
      exitCode: 0 as const,
      fileCount: 0,
      checks: [],
      baseline: "sample",
    };
    const old = saveCheckResult(root, result);
    expect(await migrateWorkbenchRecords(root, true)).toEqual({
      baseline: 1,
      check: 1,
      coordination: 0,
    });
    expect(await migrateWorkbenchRecords(root, false)).toEqual({
      migrated: true,
      counts: { baseline: 1, check: 1, coordination: 0 },
    });
    expect(
      withLocalRecords(root, (db) =>
        db.query("SELECT body FROM records WHERE kind='baseline'").get(),
      ),
    ).toEqual({ body: contents });
    expect(listCheckResults(root, "sample")).toEqual([old]);
    expect(listCheckResults(root, "other")).toEqual([]);
    const next = saveCheckResult(root, { ...result, baseline: "other" });
    expect(listCheckResults(root, "other")).toEqual([next]);
    await remove(root, "sample");
    expect(await list(root)).toEqual([]);
    expect(readFileSync(path, "utf8")).toBe(contents);
    expect(await migrateWorkbenchRecords(root, false)).toEqual({
      migrated: false,
      counts: { baseline: 0, check: 2, coordination: 0 },
    });
    expect(await list(root)).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a malformed legacy file rolls back the transaction and a corrected source can be retried", async () => {
  const root = mkdtempSync(join(tmpdir(), "rx-records-retry-"));
  try {
    const dir = join(root, "workbench", ".local", "check-results");
    mkdirSync(dir, { recursive: true });
    const bad = join(dir, "broken.json");
    writeFileSync(bad, "broken");
    await expect(migrateWorkbenchRecords(root, false)).rejects.toThrow();
    expect(readFileSync(bad, "utf8")).toBe("broken");
    expect(() => listCheckResults(root)).toThrow();
    unlinkSync(bad);
    expect(await migrateWorkbenchRecords(root, false)).toEqual({
      migrated: true,
      counts: { baseline: 0, check: 0, coordination: 0 },
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
