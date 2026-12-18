import { randomUUID } from "node:crypto";
import {
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import {
  insertLocalRecord,
  type LocalRecord,
  withLocalRecords,
} from "./workbench-record-store.mts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const sha = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const task = /^[a-zA-Z0-9_-]{1,50}$/;
const maxBytes = 512 * 1024;
const statuses = ["passed", "failed", "partial", "error", "no-changes"] as const;
const reasons = [
  "检查通过",
  "检查失败",
  "命令不可用",
  "平台不支持",
  "缺少工具",
  "未配置检查命令",
  "锁定依赖安装失败",
  "缺少锁文件",
  "项目未登记或已归档",
  "未登记路径缺少专项检查",
  "缺少 Tauri 原生检查",
  "缺少插件原生清单",
  "缺少本地依赖",
] as const;
const actions = [
  "check",
  "build",
  "lint",
  "typecheck",
  "test",
  "rules:check",
  "project:check",
  "project:health",
  "project:test",
  "workbench:check",
  "workspace:test",
  "native:check",
  "cargo check",
];
const failures = ["invalid-scope", "unavailable-base", "dirty-checkout", "check-setup"] as const;
type Row = {
  project: string;
  status: string;
  reason: string;
  action?: string;
  exitCode?: number | null;
};
export type CheckResult = {
  id: string;
  at: string;
  source: "baseline" | "commits" | "worktree";
  origin: "local" | "cnb" | "imported";
  baseline?: string;
  from?: string;
  to?: string;
  status: (typeof statuses)[number];
  exitCode: number;
  errorCode?: (typeof failures)[number];
  fileCount: number;
  checks: Row[];
  evidence?: { taskId: string; matchedFiles: number; checkIndexes: number[] };
};

function executed(row: Row | undefined) {
  return (
    !!row &&
    (row.status === "passed" || row.status === "failed") &&
    Number.isSafeInteger(row.exitCode)
  );
}

export function coversTask(result: CheckResult, taskId: string, baseline: string) {
  const evidence = result.evidence;
  return (
    result.origin === "local" &&
    result.source === "baseline" &&
    result.baseline === baseline &&
    !!evidence &&
    evidence.taskId === taskId &&
    evidence.matchedFiles > 0 &&
    evidence.matchedFiles <= result.fileCount &&
    evidence.checkIndexes.length > 0 &&
    evidence.checkIndexes.every((i) => executed(result.checks[i]))
  );
}

function directory(root: string, leaf: "check-results" | "check-inbox", create: boolean) {
  let path = root;
  for (const part of ["workbench", ".local", leaf]) {
    path = join(path, part);
    if (create) {
      try {
        mkdirSync(path, { mode: 0o700 });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
    const st = lstatSync(path, { throwIfNoEntry: false });
    if (!st) return;
    if (!st.isDirectory()) throw new Error("检查结果目录不能为链接");
  }
  return path;
}

function requireValid(value: unknown): asserts value {
  if (!value) throw new Error("检查结果格式无效");
}

function validate(data: CheckResult, id: string) {
  requireValid(
    data &&
      Object.keys(data).every((key) =>
        [
          "id",
          "at",
          "source",
          "origin",
          "baseline",
          "from",
          "to",
          "status",
          "exitCode",
          "errorCode",
          "fileCount",
          "checks",
          "evidence",
        ].includes(key),
      ),
  );
  requireValid(
    uuid.test(id) &&
      data.id === id &&
      typeof data.at === "string" &&
      Number.isFinite(Date.parse(data.at)) &&
      new Date(data.at).toISOString() === data.at,
  );
  requireValid(
    ["baseline", "commits", "worktree"].includes(data.source) &&
      ["local", "cnb", "imported"].includes(data.origin) &&
      statuses.includes(data.status),
  );
  requireValid(
    data.source === "baseline"
      ? typeof data.baseline === "string" && task.test(data.baseline) && data.origin === "local"
      : data.baseline === undefined,
  );
  for (const ref of [data.from, data.to]) {
    if (ref !== undefined) requireValid(typeof ref === "string" && sha.test(ref));
  }
  if (data.source === "commits" && data.status !== "error") requireValid(data.from && data.to);
  if (data.errorCode !== undefined)
    requireValid(data.status === "error" && failures.includes(data.errorCode));
  requireValid(
    [0, 1].includes(data.exitCode) &&
      Number.isSafeInteger(data.fileCount) &&
      data.fileCount >= 0 &&
      Array.isArray(data.checks) &&
      data.checks.length <= 2048,
  );
  for (const row of data.checks) {
    requireValid(
      row &&
        Object.keys(row).every((key) =>
          ["project", "status", "reason", "exitCode", "action"].includes(key),
        ),
    );
    requireValid(
      typeof row.project === "string" &&
        /^(?:\.|[\w-]{1,100}(?:\/[\w-]{1,100}){0,3})$/.test(row.project),
    );
    requireValid(
      ["passed", "failed", "unavailable", "uncovered"].includes(row.status) &&
        reasons.some((r) => r === row.reason),
    );
    requireValid(
      row.exitCode === undefined || row.exitCode === null || Number.isSafeInteger(row.exitCode),
    );
    if (row.action !== undefined) requireValid(actions.includes(row.action));
    if (row.status === "passed") requireValid(row.exitCode === 0 && row.reason === "检查通过");
    if (row.status === "failed") requireValid(row.exitCode !== 0 && row.reason !== "检查通过");
    if (row.status !== "passed") requireValid(row.reason !== "检查通过");
  }
  if (data.evidence !== undefined) {
    const e = data.evidence;
    requireValid(
      e &&
        data.origin === "local" &&
        data.source === "baseline" &&
        data.baseline?.startsWith("queue-") &&
        uuid.test(data.baseline.slice(6)) &&
        Object.keys(e).every((key) => ["taskId", "matchedFiles", "checkIndexes"].includes(key)) &&
        typeof e.taskId === "string" &&
        task.test(e.taskId) &&
        Number.isSafeInteger(e.matchedFiles) &&
        e.matchedFiles >= 0 &&
        e.matchedFiles <= data.fileCount &&
        Array.isArray(e.checkIndexes) &&
        (!e.checkIndexes.length || e.matchedFiles > 0) &&
        e.checkIndexes.length <= data.checks.length &&
        e.checkIndexes.every(
          (index, i) =>
            Number.isSafeInteger(index) &&
            index > (e.checkIndexes[i - 1] ?? -1) &&
            executed(data.checks[index]),
        ),
    );
  }
  if (data.status === "error") requireValid(data.exitCode === 1 && !data.checks.length);
  else if (!data.fileCount)
    requireValid(data.status === "no-changes" && !data.checks.length && !data.exitCode);
  else {
    requireValid(data.checks.length > 0);
    const failed = data.checks.some((row) => row.status === "failed");
    const partial = data.checks.some(
      (row) => row.status === "unavailable" || row.status === "uncovered",
    );
    requireValid(data.status === (failed ? "failed" : partial ? "partial" : "passed"));
    if (!partial || failed || data.origin !== "local")
      requireValid(data.exitCode === Number(failed || partial));
  }
  return data;
}

function read(dir: string, id: string) {
  requireValid(uuid.test(id));
  const path = join(dir, id + ".json");
  const st = lstatSync(path);
  requireValid(st.isFile() && st.nlink === 1 && st.size <= maxBytes);
  return validate(JSON.parse(readFileSync(path, "utf8")), id);
}

function recordOf(result: CheckResult): LocalRecord {
  return {
    id: result.id,
    revision: 1,
    at: Date.parse(result.at),
    scope: result.baseline ?? "",
    body: JSON.stringify(result),
  };
}

export function* legacyChecks(root: string) {
  const dir = directory(root, "check-results", false);
  if (!dir) return;
  for (const file of readdirSync(dir))
    if (file.endsWith(".json")) yield recordOf(read(dir, file.slice(0, -5)));
}

function publish(root: string, result: CheckResult) {
  const text = JSON.stringify(validate(result, result.id)) + "\n";
  requireValid(Buffer.byteLength(text) <= maxBytes);
  const stored = withLocalRecords(root, (db) => insertLocalRecord(db, "check", recordOf(result)));
  if (stored !== undefined) {
    if (!stored) throw new Error("检查记录已存在");
    return result;
  }
  const dir = directory(root, "check-results", true)!;
  const tmp = join(dir, randomUUID() + ".tmp");
  writeFileSync(tmp, text, { mode: 0o600, flag: "wx" });
  try {
    linkSync(tmp, join(dir, result.id + ".json"));
  } finally {
    unlinkSync(tmp);
  }
  return result;
}

function summaryReason(row: Row) {
  if (row.status === "passed") return "检查通过";
  if (row.reason.includes("不支持平台")) return "平台不支持";
  if (row.reason.includes("缺少命令")) return "缺少工具";
  if (reasons.some((reason) => reason === row.reason)) return row.reason;
  return row.status === "failed" ? "检查失败" : "命令不可用";
}

export function saveCheckResult(
  root: string,
  result: Omit<CheckResult, "id" | "at" | "checks"> & {
    checks: (Row & { step?: { args: string[] } })[];
  },
) {
  // Never persist raw CLI flags, output, command lines, filenames or exception messages.
  const checks = result.checks.map(({ project, status, reason, exitCode, step }) => ({
    project,
    status,
    action:
      step?.args[0] === "cargo" ? "cargo check" : actions.find((key) => key === step?.args.at(-1)),
    reason: summaryReason({ project, status, reason }),
    exitCode,
  }));
  return publish(root, { ...result, checks, id: randomUUID(), at: new Date().toISOString() });
}

export function listCheckResults(
  root: string,
  baseline?: string,
  onInvalid?: () => void,
): CheckResult[] {
  const stored = withLocalRecords(root, (db) => {
    const query =
      baseline === undefined
        ? db
            .query<{ id: string; body: string }, []>(
              "SELECT id,body FROM records WHERE kind='check' ORDER BY at DESC,id",
            )
            .all()
        : db
            .query<{ id: string; body: string }, [string]>(
              "SELECT id,body FROM records WHERE kind='check' AND scope=? ORDER BY at DESC,id",
            )
            .all(baseline);
    return query.flatMap(({ id, body }) => {
      try {
        return [validate(JSON.parse(body), id)];
      } catch {
        onInvalid?.();
        return [];
      }
    });
  });
  if (stored) return stored;
  const dir = directory(root, "check-results", false);
  if (!dir) return [];
  const results: CheckResult[] = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".json")) continue;
    try {
      const row = read(dir, file.slice(0, -5));
      if (baseline === undefined || row.baseline === baseline) results.push(row);
    } catch {
      onInvalid?.();
    }
  }
  return results.sort((a, b) => b.at.localeCompare(a.at));
}

export function importCheckResult(root: string, id: string) {
  const dir = directory(root, "check-inbox", false);
  requireValid(dir);
  const data = read(dir, id);
  requireValid(data.source === "commits" && data.origin === "cnb" && !data.baseline);
  return publish(root, { ...data, origin: "imported" });
}
