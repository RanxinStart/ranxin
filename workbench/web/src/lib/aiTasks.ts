import type { ActivityDto, CheckResultDto, UserTaskStatus } from "@/types/aiTasks";
import { emptyPrompts, type PromptStore, renderBuiltin } from "../../../shared/prompt-templates";

// 服务端只接受任务标识、标题、输入和状态（及可选的后续任务来源）。
// 本地去重用的 key 等字段不得进入请求体，否则接口会以 400 拒绝整次提交。
export function userTaskRequestBody(task: {
  id: string;
  title: string;
  input: string;
  status?: UserTaskStatus;
  fromTaskId?: string;
  key?: string;
}) {
  return {
    id: task.id,
    title: task.title,
    input: task.input,
    ...(task.status ? { status: task.status } : {}),
    ...(task.fromTaskId ? { fromTaskId: task.fromTaskId } : {}),
  };
}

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

export function pendingUserTask(task: Task) {
  return task.source === "user" && task.status === "queued" && !task.owner;
}

export function editableUserTask(task: Task) {
  return (
    task.source === "user" &&
    !task.owner &&
    (task.status === "draft" || task.status === "pending" || task.status === "queued")
  );
}

export function confirmableUserTasks(tasks: readonly Task[]) {
  return tasks
    .filter((task) => task.source === "user" && task.status === "pending" && !task.owner)
    .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt));
}

export function draftUserTasks(tasks: readonly Task[]) {
  return tasks
    .filter((task) => task.source === "user" && task.status === "draft" && !task.owner)
    .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

// 待分配用户任务按工作台调整的优先顺序排列，未登记的项沿用登记顺序。
export function pendingUserTasks(tasks: readonly Task[], order: readonly string[] = []) {
  const pending = tasks.filter(pendingUserTask);
  const byId = new Map(pending.map((task) => [task.id, task]));
  const ordered: Task[] = [];
  for (const id of order) {
    const task = byId.get(id);
    if (!task) continue;
    ordered.push(task);
    byId.delete(id);
  }
  for (const task of pending) if (byId.has(task.id)) ordered.push(task);
  return ordered;
}

// 指定任务的领取指令只列出这些 ID 和顺序，复制或调整顺序都不改变任务分配状态。
export function userTaskClaimInstruction(
  repositoryRoot: string,
  ids: readonly string[],
  store: PromptStore = emptyPrompts(),
) {
  return (
    renderBuiltin("queue-order", store, {
      任务列表: ids.map((id, index) => `${index + 1}. ${id}`).join("\n"),
    }) + `\n仓库：${repositoryRoot}`
  );
}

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

// 发现任务只复制分析指令；分析、挑选和录入都不领取或执行任务。
export function discoverTasksInstruction(
  repositoryRoot: string,
  store: PromptStore = emptyPrompts(),
) {
  return renderBuiltin("queue-discover", store, { 仓库目录: repositoryRoot });
}
