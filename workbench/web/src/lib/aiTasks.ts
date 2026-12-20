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
export function userTaskClaimInstruction(repositoryRoot: string, ids: readonly string[]) {
  return [
    "请按以下顺序领取并完成工作台中的用户任务（只处理这些任务 ID，不换领其他任务）：",
    ...ids.map((id, index) => `${index + 1}. ${id}`),
    "若某项已被领取、取消或范围冲突，请说明情况，不自行改用其他任务。",
    "规则：docs/guides/ai-workflows.md「用户任务收件箱」。",
    `仓库：${repositoryRoot}`,
  ].join("\n");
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
export function discoverTasksInstruction(repositoryRoot: string) {
  return [
    "请分析当前项目的下一步工作建议。先读根 AGENTS.md 与相关项目规则，只读分析，不修改代码、不领取或执行任务。",
    `仓库：${repositoryRoot}`,
    "按项目范围综合以下信息：近期 Git 提交、未提交改动（git status / diff）、已完成任务的后续空间、有效待办（工作台 AI 任务与项目待办）、常用项目、技术偏好与既有约定，以及明确放弃的方向。",
    "排除重复、已完成、已放弃和过时事项；不要重复已有待分配任务。",
    "给出编号候选清单（1. 2. 3. …），每项列出：短标题、依据（具体提交、文件、待办或记录）、预期收益、估计工作量（小/中/大），并标注属于「已有问题」还是「新创意」。",
    "列完后请我按编号挑选（例如回复 1,3）。只有我明确确认的编号才录入，不要自行录入、领取或执行。",
    "录入确认项时保持用户来源、排队、待分配：",
    "bun run ai:task user-add <任务ID> <短标题> <输入>",
    "其中任务ID 为 user- 加随机 UUID；输入保留候选的依据与验收要点，不写凭证。",
    "规则：docs/guides/ai-workflows.md「用户任务收件箱」。",
  ].join("\n");
}
