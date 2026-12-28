import { expect, test } from "bun:test";
import {
  checkCounts,
  executionIssue,
  leaseExpired,
  pendingUserTasks,
  queueSummary,
  recentTasks,
  userTaskClaimInstruction,
  userTaskRequestBody,
} from "../src/lib/aiTasks";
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

test("手工关闭入口仅限执行中且租约已到期的任务", () => {
  const now = Date.parse("2026-12-28T10:00:00.000Z");
  const task: ActivityDto["tasks"][number] = {
    id: "expired",
    owner: "agent",
    status: "active",
    updatedAt: new Date(now - 7200_000).toISOString(),
    leaseUntil: new Date(now).toISOString(),
    pathCount: 1,
    baseline: null,
    checkId: null,
    conflicts: [],
    coverage: "none",
  };
  expect(leaseExpired(task, now)).toBe(true);
  expect(leaseExpired(task, now - 1)).toBe(false);
  expect(leaseExpired({ ...task, status: "done" }, now)).toBe(false);
  expect(leaseExpired({ ...task, leaseUntil: null }, now)).toBe(false);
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

test("待分配用户任务按调整顺序排列，领取指令只按序号列出指定 ID", () => {
  const task = (
    id: string,
    overrides: Partial<ActivityDto["tasks"][number]> = {},
  ): ActivityDto["tasks"][number] => ({
    id,
    updatedAt: "2026-12-19T08:00:00.000Z",
    owner: "",
    status: "queued",
    coverage: "none",
    checkId: null,
    pathCount: 0,
    conflicts: [],
    baseline: null,
    leaseUntil: null,
    source: "user",
    displayName: id,
    ...overrides,
  });
  const tasks = [
    task("c"),
    task("a"),
    task("claimed", { owner: "agent" }),
    task("active", { status: "active" }),
    task("cancelled", { status: "cancelled" }),
    task("done", { status: "done" }),
    task("b"),
    task("normal", { source: undefined }),
  ];
  expect(pendingUserTasks(tasks, ["b", "missing"]).map((item) => item.id)).toEqual(["b", "c", "a"]);
  expect(pendingUserTasks(tasks).map((item) => item.id)).toEqual(["c", "a", "b"]);
  const text = userTaskClaimInstruction("/repo", ["b", "a"]);
  expect(text).toContain("仓库：/repo");
  expect(text).toContain("1. b\n2. a");
  expect(text).toContain("只处理这些任务 ID");
  expect(text.indexOf("1. b")).toBeLessThan(text.indexOf("2. a"));
  expect(text).not.toContain("1. a");
  expect(userTaskClaimInstruction("/repo", ["a"])).not.toContain("2.");
});

test("新增用户任务请求体只保留服务端允许的字段，本地去重 key 不外泄", () => {
  const local = {
    key: JSON.stringify(["标题", "输入", "queued", ""]),
    id: "user-abc",
    title: "标题",
    input: "输入",
    status: "queued" as const,
  };
  expect(userTaskRequestBody(local)).toEqual({
    id: "user-abc",
    title: "标题",
    input: "输入",
    status: "queued",
  });
  expect(userTaskRequestBody(local)).not.toHaveProperty("key");
  expect(
    userTaskRequestBody({ id: "user-def", title: "后续", input: "内容", fromTaskId: "user-abc" }),
  ).toEqual({ id: "user-def", title: "后续", input: "内容", fromTaskId: "user-abc" });
  expect(Object.keys(userTaskRequestBody({ ...local, status: "draft" })).sort()).toEqual([
    "id",
    "input",
    "status",
    "title",
  ]);
});
