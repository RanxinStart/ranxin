import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { type CheckResult, listCheckResults } from "../../../../../scripts/check-results.mts";
import {
  listPendingUserTaskOrder,
  listTasks,
  type Task,
} from "../../../../../scripts/task-queue.mts";

const git = promisify(execFile);

function coverage(task: Task, result?: CheckResult) {
  if (!result) return "none";
  if (task.covered) return "executed";
  if (result.evidence?.taskId !== task.id) return "unknown";
  return result.evidence.matchedFiles === 0 ? "outside" : "unchecked";
}

export async function activity(root: string) {
  let invalid = 0;
  const records = listCheckResults(root, undefined, () => {
    invalid++;
  });
  const entries = await listTasks(root, records);
  const byId = new Map(records.map((result) => [result.id, result]));
  const head = records.length
    ? await git("git", ["rev-parse", "--verify", "HEAD"], {
        cwd: root,
        windowsHide: true,
        timeout: 5000,
      }).then(
        ({ stdout }) => stdout.trim(),
        () => undefined,
      )
    : undefined;
  // Never expose the free-form task label, file paths, commands or process output.
  const tasks = entries.map((task) => {
    const { id, owner, status, conflicts, leaseUntil, paths, baseline, check } = task;
    return {
      id,
      displayName: task.displayName,
      summary: task.summary,
      source: task.source,
      readOnly: task.readOnly,
      manualClosure: task.manualClosure,
      updatedAt: task.updatedAt,
      owner,
      status,
      conflicts,
      leaseUntil,
      baseline,
      pathCount: paths.length,
      checkId: check?.id ?? null,
      coverage: coverage(task, check ? byId.get(check.id) : undefined),
    };
  });
  const results = records.map(
    ({ id, at, origin, source, baseline, to, status, fileCount, checks, errorCode, evidence }) => ({
      id,
      at,
      origin,
      source,
      baseline,
      to,
      status,
      errorCode,
      fileCount,
      evidence: evidence && {
        taskId: evidence.taskId,
        matchedFiles: evidence.matchedFiles,
        checkIndexes: evidence.checkIndexes,
      },
      freshness: !head || !to ? "unknown" : head !== to ? "stale" : "same",
      checks: checks.map(({ project, status, reason, exitCode, action }) => ({
        project,
        action,
        status,
        reason,
        exitCode,
      })),
    }),
  );
  const userOrder = await listPendingUserTaskOrder(root);
  return { tasks, results, invalid, userOrder };
}
