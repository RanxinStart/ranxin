import type { ActivityDto, CheckResultDto } from "@/types/aiTasks";

const issues = new Map([
  ["invalid-scope", "检查范围无效，请核对参数和基线。"],
  ["unavailable-base", "找不到比较起点，请核对提交或基线。"],
  ["dirty-checkout", "请在干净的目标提交检出中执行。"],
  ["check-setup", "检查准备失败，请核对项目配置与执行环境。"],
]);

export function executionIssue(result: CheckResultDto) {
  if (result.status !== "error") return "";
  return issues.get(result.errorCode ?? "") ?? "检查异常，请在对应执行环境核对原因。";
}

export function checkCounts(result: CheckResultDto) {
  const checks = result.checks;
  const passed = checks.filter((c) => c.status === "passed").length;
  const failed = checks.filter((c) => c.status === "failed").length;
  const unavailable = checks.filter((c) => c.status === "unavailable").length;
  const uncovered = checks.filter((c) => c.status === "uncovered").length;
  return {
    total: checks.length,
    executed: passed + failed,
    passed,
    failed,
    unavailable,
    uncovered,
  };
}

type Task = ActivityDto["tasks"][number];

export function recentTasks(tasks: readonly Task[]) {
  const updated = (task: Task) => {
    const time = Date.parse(task.updatedAt);
    return Number.isFinite(time) ? time : Number.NEGATIVE_INFINITY;
  };
  return [...tasks].sort((a, b) => updated(b) - updated(a));
}

export function leaseExpired(task: Task, now: number) {
  return task.status === "active" && !!task.leaseUntil && Date.parse(task.leaseUntil) <= now;
}

export function taskPreview(tasks: Task[], now: number) {
  const active = tasks.filter((task) => task.status === "active" && !leaseExpired(task, now));
  const queued = tasks.filter((task) => task.status === "queued");
  const expired = tasks.filter((task) => leaseExpired(task, now)).length;
  const conflicting = tasks.filter((task) => task.conflicts.length > 0).length;
  return { active, queued, expired, conflicting };
}

export function queueSummary(data: ActivityDto, now = Date.now()) {
  const tasks = data.tasks;
  const { active, conflicting } = taskPreview(tasks, now);
  return {
    total: tasks.length,
    active: active.length,
    conflicting,
    checked: tasks.filter((task) => task.coverage === "executed").length,
  };
}
