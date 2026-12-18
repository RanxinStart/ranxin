import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { link, lstat, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  insertLocalRecord,
  type LocalRecord,
  withLocalRecords,
} from "../../../../../scripts/workbench-record-store.mts";
import {
  type Draft,
  moves,
  protectedText,
  type RecordDto,
  states,
} from "../../../../shared/coordination.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";
import { begin } from "./service.ts";

export async function coordinationDirectory(root: string, create = false) {
  let dir = root;
  for (const leaf of ["workbench", ".local", "workspace", "coordination"]) {
    dir = join(dir, leaf);
    if (create)
      await mkdir(dir, { mode: 0o700 }).catch((e) => {
        if (e.code !== "EEXIST") throw e;
      });
    const stat = await lstat(dir).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    if (!stat) return;
    if (!stat.isDirectory()) throw new AppError(400, "任务目录不允许链接");
  }
  return dir;
}
const legacyName = /^([a-f0-9-]{36})\.(\d+)\.task$/;
function unpack(text: string, id: string, rev: number): RecordDto {
  const row = JSON.parse(text) as RecordDto;
  if (
    !row ||
    row.id !== id ||
    row.revision !== rev ||
    !Object.hasOwn(states, row.state) ||
    !Number.isFinite(Date.parse(row.at))
  )
    throw new AppError(409, "任务记录版本无效");
  return row;
}
function recordOf(row: RecordDto): LocalRecord {
  return {
    id: row.id,
    revision: row.revision,
    at: Date.parse(row.at),
    scope: "",
    body: JSON.stringify(row),
  };
}
export function* legacyCoordination(dir: string) {
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".task")) continue;
    const match = legacyName.exec(name);
    const revision = Number(match?.[2]);
    const id = match?.[1];
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (
      !id ||
      !Number.isSafeInteger(revision) ||
      revision <= 0 ||
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.size > 65536
    )
      throw new AppError(409, "旧任务记录异常，未迁移");
    yield recordOf(unpack(readFileSync(path, "utf8"), id, revision));
  }
}
function rowsFromSqlite(root: string, id?: string) {
  return withLocalRecords(root, (db) => {
    const rows =
      id === undefined
        ? db
            .query<{ id: string; revision: number; body: string }, []>(
              "SELECT r.id,r.revision,r.body FROM records r WHERE r.kind='coordination' AND r.revision=(SELECT MAX(revision) FROM records WHERE kind=r.kind AND id=r.id) ORDER BY r.at DESC,r.id",
            )
            .all()
        : db
            .query<{ id: string; revision: number; body: string }, [string]>(
              "SELECT id,revision,body FROM records WHERE kind='coordination' AND id=? ORDER BY revision DESC LIMIT 1",
            )
            .all(id);
    return rows.map((row) => unpack(row.body, row.id, row.revision));
  });
}
async function list(dir: string) {
  const index = new Map<string, number>();
  for (const name of await readdir(dir)) {
    const m = /^([a-f0-9-]{36})\.(\d+)\.task$/.exec(name);
    if (m?.[1]) index.set(m[1], Math.max(index.get(m[1]) ?? 0, Number(m[2])));
  }
  const rows: RecordDto[] = [];
  for (const [id, rev] of index) {
    const file = join(dir, id + "." + rev + ".task");
    const stat = await lstat(file);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 65536)
      throw new AppError(409, "任务记录异常，刷新后重试");
    rows.push(unpack(await readFile(file, "utf8"), id, rev));
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at));
}
function field(body: Record<string, unknown>, key: string, max: number) {
  const val = body[key];
  if (typeof val !== "string" || val.length > max || protectedText(val) !== val)
    throw new AppError(400, "请检查字段长度并移除凭证或本机绝对路径");
  return val.trim();
}
async function save(root: string, body: Record<string, unknown>) {
  const draft: Draft = {
    project: field(body, "project", 160),
    goal: field(body, "goal", 160),
    owner: field(body, "owner", 60),
    acceptance: field(body, "acceptance", 1200),
    paths: field(body, "paths", 3000).replaceAll("\\", "/"),
    evidence: field(body, "evidence", 2000),
    next: field(body, "next", 1200),
    reviewer: field(body, "reviewer", 60),
    state: body.state as Draft["state"],
  };
  if (
    !draft.goal ||
    !draft.owner ||
    !draft.acceptance ||
    typeof draft.state !== "string" ||
    !Object.hasOwn(states, draft.state)
  )
    throw new AppError(400, "请填写目标、执行方和验收条件");
  if (!/^[\w-]+(?:\/[\w-]+)*$/.test(draft.project)) throw new AppError(400, "请选择仓内项目");
  const registry = join(root, "projects.json");
  if (!(await lstat(registry)).isFile()) throw new AppError(400, "无效的项目清单");
  const projects = JSON.parse(await readFile(registry, "utf8"));
  if (!Object.hasOwn(projects, draft.project) || projects[draft.project]?.[3] === "archived")
    throw new AppError(400, "项目未登记或已归档");
  const paths = draft.paths
    .split(/\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (
    paths.some((p) =>
      p
        .split("/")
        .some((seg) => !seg || seg.startsWith(".") || /[<>:"|?*]|[. ]$|\p{Cc}/u.test(seg)),
    )
  )
    throw new AppError(400, "请每行填写一个项目内相对文件路径，不接受隐藏文件或通配符");
  draft.paths = [...new Set(paths)].join("\n");
  if (body.id !== undefined && (typeof body.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id)))
    throw new AppError(400, "无效记录标识");
  const stored = rowsFromSqlite(root, body.id as string | undefined);
  const dir = stored === undefined ? await coordinationDirectory(root, true) : undefined;
  const old = body.id
    ? (stored?.[0] ?? (dir ? (await list(dir)).find((row) => row.id === body.id) : undefined))
    : undefined;
  if ((body.id && !old) || body.revision !== (old?.revision ?? 0))
    throw new AppError(409, "记录已更新，请刷新并核对后再保存");
  if (old && old.project !== draft.project) throw new AppError(400, "项目不可修改");
  const from = old?.state ?? "todo";
  if (draft.state !== from && !moves[from].includes(draft.state))
    throw new AppError(400, "不允许此状态变更");
  if ((draft.state === "blocked" || (from === "review" && draft.state === "active")) && !draft.next)
    throw new AppError(400, "请在下一步填写阻塞或退回原因");
  if (draft.state === "done" && (!draft.evidence || !draft.reviewer))
    throw new AppError(400, "完成前请记录验收人和验证证据");
  const id = old?.id ?? randomUUID();
  let baseline = old?.baseline ?? "",
    head = old?.head ?? "",
    branch = old?.branch ?? "";
  if (draft.state === "active" && !baseline) {
    const result = await begin(root);
    baseline = result.name;
    head = result.head;
    branch =
      (
        await promisify(execFile)("git", ["branch", "--show-current"], {
          cwd: root,
          windowsHide: true,
          timeout: 5000,
        })
      ).stdout.trim() || "HEAD";
  }
  const row: RecordDto = {
    ...draft,
    id,
    baseline,
    head,
    branch,
    revision: (old?.revision ?? 0) + 1,
    at: new Date().toISOString(),
  };
  if (!dir) {
    if (
      withLocalRecords(root, (db) => insertLocalRecord(db, "coordination", recordOf(row))) !== true
    )
      throw new AppError(409, "有并发写入，请刷新后核对");
    return row;
  }
  const tmp = join(dir, randomUUID() + ".tmp");
  await writeFile(tmp, JSON.stringify(row), { flag: "wx", mode: 0o600 });
  try {
    await link(tmp, join(dir, id + "." + row.revision + ".task"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST")
      throw new AppError(409, "有并发写入，请刷新后核对");
    throw e;
  } finally {
    await unlink(tmp);
  }
  return row;
}
export function coordinationRoutes(root: string): Route[] {
  const segments = ["api", "baselines", "coordination"];
  return [
    {
      method: "GET",
      segments,
      handler: async () => {
        const stored = rowsFromSqlite(root);
        if (stored) return jsonResult(stored);
        const dir = await coordinationDirectory(root);
        return jsonResult(dir ? await list(dir) : []);
      },
    },
    {
      method: "POST",
      segments,
      handler: async ({ req }) => {
        assertLocalOrigin(req);
        if (
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["x-ranxin-action"] !== "coordinate"
        )
          throw new AppError(403, "只允许工作台同源记录任务");
        const input = await readJsonBody(req, 32768);
        if (!input || typeof input !== "object" || Array.isArray(input))
          throw new AppError(400, "任务格式不正确");
        try {
          return jsonResult(await save(root, input as Record<string, unknown>));
        } catch (e) {
          if (e instanceof AppError) throw e;
          throw new AppError(503, "任务保存失败，请检查本机目录与 Git 状态");
        }
      },
    },
  ];
}
