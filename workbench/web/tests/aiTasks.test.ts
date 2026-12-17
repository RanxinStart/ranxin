import { expect, test } from "bun:test";
import { checkCounts, executionIssue, queueSummary, recentTasks } from "../src/lib/aiTasks";
import type { ActivityDto, CheckResultDto } from "../src/types/aiTasks";

test("execution coverage counts failures but not absent checks, blocked tools or empty runs", () => {
  const result: CheckResultDto = {
    id: "mixed",
    at: "2026-01-01T00:00:00.000Z",
    source: "baseline",
    origin: "local",
    freshness: "stale",
    status: "failed",
    fileCount: 2,
    checks: [
      { project: "a", status: "passed", reason: "检查通过" },
      { project: "b", status: "failed", reason: "检查失败" },
      { project: "c", status: "uncovered", reason: "未配置检查命令" },
      { project: "d", status: "unavailable", reason: "平台不支持" },
    ],
  };
  expect(checkCounts(result)).toEqual({
    total: 4,
    executed: 2,
    passed: 1,
    failed: 1,
    unavailable: 1,
    uncovered: 1,
  });
  const data: ActivityDto = {
    invalid: 0,
    tasks: ["mixed", "empty", null].map((checkId, i) => ({
      id: String(i),
      updatedAt: result.at,
      owner: "",
      status: i === 0 ? "active" : "queued",
      coverage: i === 0 ? "executed" : "none",
      checkId,
      pathCount: 1,
      conflicts: i === 1 ? ["0"] : [],
      baseline: null,
      leaseUntil: null,
    })),
    results: [result, { ...result, id: "empty", fileCount: 0, status: "no-changes", checks: [] }],
  };
  expect(executionIssue(result)).toBe("");
  expect(executionIssue({ ...result, status: "error" })).toContain("检查异常");
  expect(executionIssue({ ...result, status: "error", errorCode: "dirty-checkout" })).toContain(
    "干净",
  );
  expect(queueSummary(data)).toEqual({ total: 3, checked: 1, active: 1, conflicting: 1 });
  for (const coverage of ["outside", "unknown", "unchecked"] as const) {
    expect(
      queueSummary({ ...data, tasks: data.tasks.map((task) => ({ ...task, coverage })) }).checked,
    ).toBe(0);
  }
  expect(queueSummary({ tasks: [], results: [], invalid: 0 }).total).toBe(0);
});

test("任务详情按最近更新排序，同时间保持原顺序，旧数据无有效时间放最后，不改变桌面队列", () => {
  const tasks: ActivityDto["tasks"] = [
    "2026-12-16T10:00:00Z",
    "",
    "2026-12-17T12:45:00+08:00",
    "2026-12-17T04:45:00Z",
    "2026-12-17T05:00:00Z",
  ].map((updatedAt, index) => ({
    id: String(index),
    updatedAt,
    owner: "",
    status: index === 4 ? "done" : "active",
    coverage: "none",
    checkId: null,
    pathCount: 1,
    conflicts: [],
    baseline: null,
    leaseUntil: null,
  }));
  expect(recentTasks(tasks).map((t) => t.id)).toEqual(["4", "2", "3", "0", "1"]);
  expect(tasks.map((t) => t.id)).toEqual(["0", "1", "2", "3", "4"]);
});
