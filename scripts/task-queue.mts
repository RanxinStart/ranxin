import { randomUUID } from "node:crypto";
import { watch } from "node:fs";
import { link, lstat, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { begin, remove } from "../workbench/server/src/modules/baselines/service.ts";
import { protectedText } from "../workbench/shared/coordination.ts";
import { coversTask, listCheckResults } from "./check-results.mts";
import { canonicalPath } from "./layout.mjs";
import { appendTaskStore, hasTaskSqlite, initTaskStore, readTaskStore, subscribeTaskEvents } from "./task-store.mts";

type Entry = {
  id: string;
  title: string;
  displayName?: string;
  summary?: string;
  source?: "user";
  readOnly?: true;
  owner: string;
  status: "queued" | "active" | "done" | "cancelled";
  paths: string[];
  createdAt: string;
  updatedAt: string;
  baseline: string | null;
  leaseUntil: string | null;
};
export type Task = Entry & {
  conflicts: string[];
  covered: boolean;
  check: { id: string; status: string; at: string } | null;
};
type Event = { action: string; actor: string; entry?: Entry; input?: string; order?: string[] };
const leaseMs = 2 * 60 * 60 * 1000;
const actions = ["add", "assign", "claim", "next", "renew", "release", "recover", "done", "cancel"];

function identifier(value: string) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,50}$/.test(value))
    throw new Error("任务和代理标识仅限 1 至 50 个字母、数字、下划线或短横线");
  return value;
}
function label(value: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 120 || /\p{Cc}/u.test(value))
    throw new Error("请提供不超过 120 字的单行任务名");
  return value.trim();
}
// 展示字段只能显式提供，旧任务不从私有标题推断。
function displayLabel(value: string) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    !/^[\p{L}\p{N} ()（）·，、_-]{1,48}$/u.test(value) ||
    protectedText(value) !== value
  )
    throw new Error("工作台短标题限 1 至 48 字，请使用简短描述，不含路径或凭证");
  return value.trim();
}
function summaryLabel(value: string) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    !/^[\p{L}\p{N} ()（）·，、。！？「」_-]{1,120}$/u.test(value) ||
    protectedText(value) !== value
  )
    throw new Error("任务简述限 1 至 120 字，请使用单行文字，不含路径或凭证");
  return value.trim();
}
export class UserTaskError extends Error {
  constructor(readonly status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

function inputText(value: unknown): string {
  if (typeof value !== "string") throw new UserTaskError(400, "请填写任务输入");
  const normalized = value.replaceAll("\r\n", "\n");
  if (!normalized.trim() || normalized.length > 4000 || /\p{Cc}/u.test(normalized.replace(/[\n\t]/g, "")))
    throw new UserTaskError(400, "输入须为 1 至 4000 字，可换行，不含控制字符");
  return normalized;
}

function scopePending(entry: Entry): boolean {
  return entry.source === "user" && !entry.readOnly && entry.paths.length === 0;
}

function scope(value: string) {
  if (value === ".") return value;
  if (typeof value !== "string" || value.length > 512 || /[\p{Cc}<>:"|?*~]/u.test(value))
    throw new Error("路径无效，请使用相对仓库根的路径");
  const path = value.replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/$/, "");
  if (
    path
      .split("/")
      .some(
        (part) =>
          !part ||
          /[. ]$/.test(part) ||
          /^(?:\.git|\.local|\.env(?:\..*)?|con|prn|aux|nul|(?:com|lpt)\d)(?:\.|$)/i.test(part),
      )
  )
    throw new Error("路径必须位于工作区内，不能含特殊目录、设备名称或环境文件");
  return canonicalPath(path);
}
async function stat(path: string) {
  return lstat(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
}
async function validatePaths(root: string, paths: string[]) {
  for (const path of paths) {
    let current = root;
    for (const part of path.split("/")) {
      current = join(current, part);
      const info = await stat(current);
      if (!info) break;
      if (!info.isDirectory() && !(info.isFile() && info.nlink === 1))
        throw new Error("任务路径不能经过链接或特殊文件");
    }
  }
}
function key(path: string) {
  return canonicalPath(path.replaceAll("\\", "/").normalize("NFC").toLowerCase());
}
// Scope attribution is directional. A parent file cannot cover a more specific claim.
export function inScope(path: string, paths: string[]): boolean {
  const file = key(path);
  if (/[:\0]/.test(file) || file.split("/").some((part) => !part || part === "." || part === ".."))
    return false;
  return paths.some((p) => {
    const prefix = key(p);
    return prefix === "." || file === prefix || file.startsWith(prefix + "/");
  });
}
function overlaps(left: string, right: string) {
  const a = key(left),
    b = key(right);
  return a === "." || b === "." || a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
}
function conflicts(entry: Entry, entries: Entry[]) {
  return entries
    .filter(
      (other) =>
        other.status === "active" &&
        other.id !== entry.id &&
        entry.paths.some((a) => other.paths.some((b) => overlaps(a, b))),
    )
    .map((other) => other.id);
}
function timestamp(value: string) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)))
    throw new Error("任务时间异常");
  return new Date(value).toISOString();
}
// Local journals can be edited outside the CLI. Return only validated, known fields to HTTP clients.
function decode(data: string): Event {
  const { action, actor, entry, input, order } = JSON.parse(data);
  if (action === "user-order") {
    if (
      entry !== undefined ||
      input !== undefined ||
      !Array.isArray(order) ||
      order.length > 500 ||
      order.some((id) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,50}$/.test(id)) ||
      new Set(order).size !== order.length
    ) {
      throw new Error("任务记录异常");
    }
    return { action, actor: identifier(actor), order: [...order] };
  }
  if (
    !actions.includes(action) ||
    order !== undefined ||
    !entry ||
    !["queued", "active", "done", "cancelled"].includes(entry.status) ||
    !Array.isArray(entry.paths) ||
    (entry.readOnly !== undefined && entry.readOnly !== true) ||
    (entry.source !== undefined && entry.source !== "user") ||
    (entry.source === "user" && action === "add" && typeof input !== "string") ||
    (input !== undefined && (entry.source !== "user" || action !== "add")) ||
    (entry.readOnly
      ? entry.paths.length !== 0 || entry.baseline !== null
      : !entry.paths.length &&
        (entry.source !== "user" || !["queued", "cancelled"].includes(entry.status) ||
          entry.owner !== "" || entry.baseline !== null)) ||
    entry.paths.length > 32 ||
    (entry.baseline !== null &&
      (typeof entry.baseline !== "string" || !/^queue-[0-9a-f-]{36}$/.test(entry.baseline))) ||
    (entry.status === "active" && (!entry.owner || (!entry.readOnly && !entry.baseline) || !entry.leaseUntil))
  ) {
    throw new Error("任务记录异常");
  }
  return {
    action,
    actor: identifier(actor),
    ...(input !== undefined && { input: inputText(input) }),
    entry: {
      id: identifier(entry.id),
      title: label(entry.title),
      ...(entry.displayName !== undefined && { displayName: displayLabel(entry.displayName) }),
      ...(entry.summary !== undefined && { summary: summaryLabel(entry.summary) }),
      ...(entry.readOnly && { readOnly: true as const }),
      ...(entry.source === "user" && { source: "user" as const }),
      status: entry.status,
      owner: entry.owner === "" ? "" : identifier(entry.owner),
      paths: entry.paths.map(scope),
      baseline: entry.baseline,
      createdAt: timestamp(entry.createdAt),
      updatedAt: timestamp(entry.updatedAt),
      leaseUntil: entry.leaseUntil === null ? null : timestamp(entry.leaseUntil),
    },
  };
}

async function legacyJournal(root: string, create = false, allowFence = false) {
  let dir = root;
  const events: Event[] = [];
  for (const part of ["workbench", ".local", "task-queue"]) {
    dir = join(dir, part);
    if (create)
      await mkdir(dir).catch((error) => {
        if (error.code !== "EEXIST") throw error;
      });
    const info = await stat(dir);
    if (!info && !create) return { dir, events };
    if (!info?.isDirectory()) throw new Error("任务目录无效，不能使用链接");
  }
  const files = (await readdir(dir)).filter((name) => name.endsWith(".json")).sort();
  for (const name of files) {
    const path = join(dir, name);
    let info = await stat(path);
    // A writer can crash between linking and removing its temporary name. Only accept
    // that second link when both names refer to the same file inside this journal.
    let publishing = false;
    if (allowFence && name === sequence(events.length) && name === files.at(-1) &&
        info?.isDirectory() && (await readdir(path)).length === 0)
      return { dir, events, fence: name };
    if (info?.isFile() && info.nlink === 2) {
      for (const candidate of await readdir(dir)) {
        if (!/^[0-9a-f-]{36}\.tmp$/.test(candidate)) continue;
        const temp = await stat(join(dir, candidate));
        if (temp?.isFile() && temp.dev === info.dev && temp.ino === info.ino) {
          publishing = true;
          break;
        }
      }
      if (!publishing) info = await stat(path);
    }
    if (
      name !== sequence(events.length) ||
      !info?.isFile() ||
      (!publishing && info.nlink !== 1) ||
      info.size > 128 * 1024
    )
      throw new Error("任务日志不连续或文件异常，请先核查本地任务记录");
    try {
      events.push(decode(await readFile(path, "utf8")));
    } catch {
      throw new Error("无法解析本地任务记录，请核查 " + name);
    }
  }
  return { dir, events, fence: undefined };
}
async function journal(root: string, create = false) {
  if (hasTaskSqlite(root)) return { dir: "", events: readTaskStore(root).map(decode) };
  return legacyJournal(root, create);
}

export async function migrateTaskStore(root: string) {
  if (hasTaskSqlite(root)) {
    // 进程若在创建数据库后、提交前退出，明确的迁移命令可从冻结日志安全恢复。
    try { return { migrated: false, events: readTaskStore(root).length }; }
    catch { /* 只有验证过且已冻结的旧日志可用于恢复。 */ }
  }
  let snapshot = await legacyJournal(root, true, true);
  if (!snapshot.fence) {
    try { await mkdir(join(snapshot.dir, sequence(snapshot.events.length))); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      throw new Error("旧任务队列有并发写入，请重新运行迁移");
    }
    snapshot = await legacyJournal(root, false, true);
  }
  if (!snapshot.fence) throw new Error("无法冻结旧任务队列，未迁移");
  const original = snapshot.events.map((event) => JSON.stringify(event));
  const migrated = initTaskStore(root, original);
  const imported = readTaskStore(root);
  if (migrated && (imported.length !== original.length || imported.some((event, i) => event !== original[i])))
    throw new Error("迁移读回校验失败，已保留并冻结原日志");
  return { migrated, events: imported.length };
}
function sequence(previous: number) {
  return String(previous + 1).padStart(12, "0") + ".json";
}
// Publishing the immutable next event is the compare-and-swap. No process lock survives a crash.
async function publish(root: string, dir: string, previous: number, event: Event) {
  if (!dir) return appendTaskStore(root, previous, JSON.stringify(event));
  const temp = join(dir, randomUUID() + ".tmp");
  await writeFile(temp, JSON.stringify(event), { flag: "wx", mode: 0o600 });
  try {
    await link(temp, join(dir, sequence(previous)));
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    await unlink(temp).catch(() => {});
  }
}
function current(events: Event[]): Entry[] {
  const entries = new Map<string, Entry>();
  for (const event of events) if (event.entry) entries.set(event.entry.id, event.entry);
  return [...entries.values()];
}
function pendingUserEntries(entries: Entry[]) {
  return entries.filter((entry) => entry.source === "user" && entry.status === "queued" && !entry.owner);
}
// 待分配用户任务优先按工作台调整的顺序排列，未登记或新增的项沿用登记顺序。
function orderedPendingUsers(events: Event[]) {
  const pending = pendingUserEntries(current(events));
  const order = [...events].reverse().find((event) => event.action === "user-order")?.order;
  if (!order?.length) return pending;
  const byId = new Map(pending.map((entry) => [entry.id, entry]));
  const ordered: Entry[] = [];
  for (const id of order) {
    const entry = byId.get(id);
    if (!entry) continue;
    ordered.push(entry);
    byId.delete(id);
  }
  for (const entry of pending) if (byId.has(entry.id)) ordered.push(entry);
  return ordered;
}
export async function listPendingUserTaskOrder(root: string) {
  return orderedPendingUsers((await journal(root)).events).map((entry) => entry.id);
}
export async function setUserTaskOrder(root: string, input: unknown) {
  if (!Array.isArray(input) || input.length > 500) throw new UserTaskError(400, "任务顺序无效");
  let order: string[];
  try {
    order = input.map((id) => identifier(id));
  } catch {
    throw new UserTaskError(400, "任务顺序无效");
  }
  if (new Set(order).size !== order.length) throw new UserTaskError(400, "任务顺序包含重复项");
  for (let attempt = 0; attempt < 16; attempt++) {
    const { dir, events } = await journal(root, true);
    const pendingIds = new Set(pendingUserEntries(current(events)).map((entry) => entry.id));
    if (order.length !== pendingIds.size || order.some((id) => !pendingIds.has(id)))
      throw new UserTaskError(409, "待分配的用户任务已变化，请刷新后重试");
    if (orderedPendingUsers(events).every((entry, index) => entry.id === order[index])) return { order };
    const event: Event = { action: "user-order", actor: "local", order };
    if (await publish(root, dir, events.length, event)) return { order };
  }
  throw new UserTaskError(409, "队列正在变更，请重试");
}
export async function addUserTask(root: string, id: unknown, title: unknown, input: unknown) {
  if (typeof id !== "string" || !/^user-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id))
    throw new UserTaskError(400, "任务登记标识无效");
  let displayName: string;
  try {
    if (typeof title !== "string") throw new Error();
    displayName = displayLabel(title);
  } catch {
    throw new UserTaskError(400, "标题限 1 至 48 字，请使用简短描述，不含路径或凭证");
  }
  const text = inputText(input);
  for (let attempt = 0; attempt < 16; attempt++) {
    const { dir, events } = await journal(root, true);
    const previous = events.find((event) => event.entry?.id === id);
    if (previous?.entry) {
      if (previous.entry.source === "user" && previous.entry.displayName === displayName && previous.input === text)
        return { id };
      throw new UserTaskError(409, "该任务登记标识已存在，请新建任务后再提交");
    }
    const now = new Date().toISOString();
    const event: Event = {
      action: "add", actor: "local", input: text,
      entry: {
        id, title: displayName, displayName, source: "user", paths: [], owner: "",
        status: "queued", baseline: null, leaseUntil: null, createdAt: now, updatedAt: now,
      },
    };
    if (await publish(root, dir, events.length, event)) return { id };
  }
  throw new UserTaskError(409, "队列正在变更，请重试");
}

export async function readUserTaskInput(root: string, id: string) {
  const event = (await journal(root)).events.find(
    (event) => event.action === "add" && event.entry?.source === "user" && event.entry.id === id,
  );
  if (!event || event.input === undefined) throw new UserTaskError(404, "该任务没有已登记的用户输入");
  return { id, input: event.input };
}

export async function claimForBaseline(root: string, baseline: string) {
  if (!/^queue-[0-9a-f-]{36}$/.test(baseline)) return undefined;
  const claims = (await journal(root)).events.filter(
    ({ action, entry }) =>
      (action === "claim" || action === "next") &&
      entry?.status === "active" &&
      entry.baseline === baseline,
  );
  if (claims.length > 1) throw new Error("基线关联了多个领取事件，无法确定任务归属");
  const entry = claims[0]?.entry;
  return entry ? { id: entry.id, paths: entry.paths } : undefined;
}
export async function listTasks(root: string, results = listCheckResults(root)): Promise<Task[]> {
  const entries = current((await journal(root)).events);
  if (!entries.length) return [];
  return entries.map((entry) => {
    const result = entry.baseline && results.find((r) => r.baseline === entry.baseline);
    return {
      ...entry,
      conflicts: entry.status === "queued" ? conflicts(entry, entries) : [],
      covered: !!(result && entry.baseline && coversTask(result, entry.id, entry.baseline)),
      check: result ? { id: result.id, at: result.at, status: result.status } : null,
    };
  });
}

export class TaskPathConflict extends Error {
  constructor(blocked: string[]) {
    super("路径冲突，进行中的任务 " + blocked.join(", "));
  }
}

function transition(entries: Entry[], args: string[], now: string): Event {
  const [action = "", id = "", actor = "", ...parts] = args;
  if (action === "cancel-queued") {
    if (args.length !== 2) throw new Error("用法：cancel-queued <任务ID>");
    const task = entries.find((entry) => entry.id === identifier(id));
    if (task?.status !== "queued") throw new Error("只能手动取消仍在排队的任务");
    if (entries.some((entry) => entry.status === "active"))
      throw new Error("还有任务在执行，不能手动取消排队任务");
    return {
      action: "cancel",
      actor: "local",
      entry: { ...task, status: "cancelled", leaseUntil: null, updatedAt: now },
    };
  }
  if (action === "claim-user") {
    const task = entries.find((entry) => entry.id === identifier(id));
    const who = identifier(actor);
    if (task?.source !== "user" || task.status !== "queued" || task.owner)
      throw new Error("只能领取未分配且排队中的用户任务");
    const readOnly = parts.length === 1 && parts[0] === "--read-only";
    if (!readOnly && (!parts.length || parts.length > 32 || parts.some((part) => part.startsWith("--"))))
      throw new Error("请提供 1 至 32 个仓内路径，或只读任务使用 --read-only");
    const entry: Entry = {
      ...task,
      paths: readOnly ? [] : [...new Set(parts.map(scope))],
      readOnly: readOnly ? true : undefined,
      status: "active",
      owner: who,
      updatedAt: now,
      leaseUntil: new Date(Date.parse(now) + leaseMs).toISOString(),
      baseline: readOnly ? null : "queue-" + randomUUID(),
    };
    const blocked = conflicts(entry, entries);
    if (blocked.length) throw new TaskPathConflict(blocked);
    return { action: "claim", actor: who, entry };
  }
  if (!actions.includes(action)) throw new Error("未知任务操作");
  const fields: Pick<Entry, "displayName" | "summary" | "readOnly"> = {};
  const start = parts.findIndex((part) => part.startsWith("--"));
  const options = start < 0 ? [] : parts.splice(start);
  function optionValue() {
    const value = options.shift();
    if (!value || value.startsWith("--")) throw new Error("缺少任务选项值");
    return value;
  }
  while (options.length) {
    const flag = options.shift();
    if (flag === "--read-only" && action === "add" && !fields.readOnly) {
      fields.readOnly = true;
    } else if (flag === "--display" && ["add", "renew"].includes(action) && !fields.displayName) {
      fields.displayName = displayLabel(optionValue());
    } else if (flag === "--summary" && ["add", "renew", "done"].includes(action) && !fields.summary) {
      fields.summary = summaryLabel(optionValue());
    } else {
      throw new Error("请检查任务选项，路径应放在选项之前");
    }
  }
  if (action === "add") {
    identifier(id);
    if (entries.some((e) => e.id === id)) throw new Error("任务 ID 已存在");
    if (fields.readOnly && parts.length) throw new Error("只读任务不指定写入路径");
    if (!fields.readOnly && (!parts.length || parts.length > 32)) throw new Error("请指定 1 至 32 个任务路径");
    return {
      action,
      actor: "local",
      entry: {
        id,
        title: label(actor),
        ...fields,
        paths: [...new Set(parts.map(scope))],
        owner: "",
        status: "queued",
        baseline: null,
        leaseUntil: null,
        createdAt: now,
        updatedAt: now,
      },
    };
  }
  const who = identifier(action === "next" ? id : actor);
  if (parts.length || (action === "next" && args.length !== 2))
    throw new Error("请检查任务参数");
  const task =
    action === "next"
      ? entries.find(
          (e) =>
            e.status === "queued" && !scopePending(e) && (!e.owner || e.owner === who) && !conflicts(e, entries).length,
        )
      : entries.find((e) => e.id === id);
  if (!task) throw new Error(action === "next" ? "没有可领取的任务" : "未找到任务");
  const entry = { ...task, ...fields, updatedAt: now };
  const lease = new Date(Date.parse(now) + leaseMs).toISOString();
  if ((action === "assign" || action === "claim") && scopePending(task))
    throw new Error("用户任务尚未核对范围，请使用 claim-user 领取");
  if (action === "assign") {
    if (task.status !== "queued") throw new Error("只能分配排队中的任务");
    entry.owner = who;
  } else if (action === "recover") {
    if (task.status !== "active" || !task.leaseUntil || task.leaseUntil > now)
      throw new Error("只能回收租约到期的进行中任务");
    Object.assign(entry, { status: "queued", owner: "", leaseUntil: null });
  } else {
    if (task.owner && task.owner !== who) throw new Error("任务已分配给其他代理");
    if (action === "claim" || action === "next") {
      if (task.status !== "queued") throw new Error("仅排队中的任务可领取");
      const blocked = conflicts(task, entries);
      if (blocked.length) throw new TaskPathConflict(blocked);
      Object.assign(entry, {
        status: "active",
        owner: who,
        leaseUntil: lease,
        baseline: task.readOnly ? null : "queue-" + randomUUID(),
      });
    } else if (action === "cancel" && ["active", "queued"].includes(task.status)) {
      Object.assign(entry, { status: "cancelled", leaseUntil: null });
    } else {
      if (task.status !== "active") throw new Error("任务未处于进行中状态");
      if (action === "renew") {
        entry.leaseUntil = lease;
      }
      if (action === "release")
        Object.assign(entry, { status: "queued", owner: "", leaseUntil: null });
      if (action === "done") Object.assign(entry, { status: "done", leaseUntil: null });
    }
  }
  return { action, actor: action === "assign" ? "local" : who, entry };
}

async function waitForClaim(root: string, args: string[], seconds: number, onWaiting?: () => void, signal?: AbortSignal) {
  // 先挂监听再尝试领取，避免在第一次冲突和监听之间错过释放事件。
  const { dir, events } = await journal(root);
  if (!events.some(({ entry }) => entry?.id === args[1])) throw new Error("未找到任务");
  let generation = 0;
  let announced = false;
  let wake: (() => void) | undefined;
  let failure: Error | undefined;
  const notify = () => { generation++; wake?.(); };
  const unsubscribe = !dir ? subscribeTaskEvents(root, notify) : undefined;
  const watcher = dir ? watch(dir, (_, filename) => {
    if (!filename || /^\d{12}\.json$/.test(filename)) notify();
  }) : undefined;
  watcher?.on("error", (error) => {
    failure = error;
    wake?.();
  });
  signal?.addEventListener("abort", notify);
  const deadline = performance.now() + seconds * 1000;
  try {
    for (;;) {
      signal?.throwIfAborted();
      if (failure) throw new Error("无法继续监听本地任务队列", { cause: failure });
      if (performance.now() >= deadline) throw new Error("等待领取超时；未更改任务状态");
      const seen = generation;
      try {
        return await runTaskOnce(root, args, signal);
      } catch (error) {
        if (!(error instanceof TaskPathConflict)) throw error;
        if (!announced) {
          announced = true;
          onWaiting?.();
        }
      }
      // 变更若在读取日志的过程中到达，立即重新读取，而不是等下一条事件。
      if (seen !== generation || failure || signal?.aborted) continue;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => wake?.(), Math.max(0, deadline - performance.now()));
        wake = () => {
          clearTimeout(timer);
          wake = undefined;
          resolve();
        };
      });
    }
  } finally {
    signal?.removeEventListener("abort", notify);
    unsubscribe?.();
    watcher?.close();
  }
}

export async function runTask(root: string, args: string[], onWaiting?: () => void, signal?: AbortSignal) {
  if (args[0] === "claim" && args[3] === "--wait") {
    const raw = args.length === 4 ? "7200" : args[5];
    if (
      (args.length !== 4 && (args.length !== 6 || args[4] !== "--timeout-seconds")) ||
      !raw || !/^[1-9]\d{0,4}$/.test(raw) || Number(raw) > 86400
    )
      throw new Error("用法：claim <任务ID> <代理> --wait [--timeout-seconds 1至86400]");
    return waitForClaim(root, args.slice(0, 3), Number(raw), onWaiting, signal);
  }
  return runTaskOnce(root, args, signal);
}

async function runTaskOnce(root: string, args: string[], signal?: AbortSignal) {
  signal?.throwIfAborted();
  const [action = "list", id] = args;
  if (action === "list") return listTasks(root);
  if (action === "user-inbox") {
    if (args.length !== 1) throw new Error("用法：user-inbox");
    return current((await journal(root)).events)
      .filter((entry) => entry.source === "user" && entry.status === "queued" && !entry.owner)
      .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
      .map(({ id, displayName, createdAt }) => ({ id, displayName, createdAt }));
  }
  if (action === "user-input") {
    if (args.length !== 2) throw new Error("用法：user-input <任务ID>");
    return readUserTaskInput(root, identifier(id!));
  }
  if (action === "coverage") {
    const tasks = await listTasks(root);
    return {
      total: tasks.length,
      checked: tasks.filter((task) => task.covered).length,
      tasks: tasks.map(({ id, baseline, check, covered }) => ({ id, baseline, check, covered })),
    };
  }
  if (action === "history")
    return (await journal(root)).events.filter((e) => !id || e.entry?.id === id).map(({ action, actor, entry, order }) => ({ action, actor, entry, ...(order && { order }) }));
  for (let attempt = 0; attempt < 16; attempt++) {
    const { dir, events } = await journal(root, true);
    const event = transition(current(events), args, new Date().toISOString());
    const claim = action === "claim" || action === "next" || action === "claim-user";
    if (claim || action === "add") await validatePaths(root, event.entry?.paths ?? []);
    const baseline = claim ? event.entry?.baseline ?? null : null;
    if (baseline) await begin(root, baseline);
    let saved = false;
    try {
      signal?.throwIfAborted();
      saved = await publish(root, dir, events.length, event);
      if (saved) return event;
    } finally {
      if (!saved && baseline) await remove(root, baseline);
    }
  }
  throw new Error("队列近期变更频繁，请稍后重试");
}
