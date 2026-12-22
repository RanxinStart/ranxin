import { expect, test } from "bun:test";
import { activityDetailTarget, previewGroup } from "../src/components/desktop/activityPreview";
import { queueSummary, taskPreview } from "../src/lib/aiTasks";
import type { ActivityDto } from "../src/types/aiTasks";

type Task = ActivityDto["tasks"][number];
function task(id: string, status: Task["status"]): Task {
  return {
    id,
    updatedAt: "2026-01-01T00:00:00Z",
    owner: "",
    status,
    coverage: "none",
    checkId: null,
    pathCount: 1,
    conflicts: [],
    baseline: null,
    leaseUntil: null,
  };
}

test("工作动态只展示未过期的执行任务与排队任务，按登记顺序分别限三条", () => {
  const tasks = [
    task("cancelled", "cancelled"),
    task("done", "done"),
    { ...task("old", "active"), leaseUntil: "2026-01-01T00:00:00Z" },
    { ...task("t1", "active"), displayName: "核对工作台窗口" },
    ...Array.from({ length: 4 }, (_, i) => task("q" + i, "queued")),
    ...Array.from({ length: 3 }, (_, i) => task("a" + i, "active")),
  ];
  const now = Date.parse("2026-01-01T00:00:00Z");
  const { active, queued, expired } = taskPreview(tasks, now);
  expect(queueSummary({ tasks, results: [], invalid: 0 }, now).active).toBe(4);
  expect(expired).toBe(1);
  const title = (entry: Task) => entry.displayName || entry.id;
  const running = previewGroup("执行中", active, title);
  expect(running.total).toBe(4);
  expect(running.rows.map((row) => row.title)).toEqual(["核对工作台窗口", "a0", "a1"]);
  expect(previewGroup("排队中", queued, title).rows.map((row) => row.title)).toEqual([
    "q0",
    "q1",
    "q2",
  ]);
  expect(previewGroup("执行中", [], title).rows).toHaveLength(0);
});

test("工作动态按稳定 ID 打开对应 App 详情，重复点击也是新请求", () => {
  expect(activityDetailTarget("/baselines", "task-1", "1")).toEqual({
    path: "/baselines",
    query: { task: "task-1", activity: "1" },
  });
  expect(activityDetailTarget("/services", "svc/a & b", "2")).toEqual({
    path: "/services",
    query: { service: "svc/a & b", activity: "2" },
  });
  expect(activityDetailTarget("/git", "apps/demo", "3")).toEqual({
    path: "/git",
    query: { project: "apps/demo", activity: "3" },
  });
  expect(activityDetailTarget("/baselines", "task-1", "4")).not.toEqual(
    activityDetailTarget("/baselines", "task-1", "1"),
  );
});

test("项目变更保留总量和各项数量，桌面最多显示六行", () => {
  const entries = Array.from({ length: 8 }, (_, i) => ({ dir: "project" + i, changes: i + 1 }));
  const group = previewGroup(
    "有变更",
    entries,
    (n) => n.dir,
    (n) => n.changes + " 项",
    6,
  );
  expect(group.total).toBe(8);
  expect(group.rows).toHaveLength(6);
  expect(group.rows[5]).toEqual({ id: "project5", title: "project5", note: "6 项" });
});
