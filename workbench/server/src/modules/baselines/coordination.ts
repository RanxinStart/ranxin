import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { link, lstat, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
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

async function storage(root: string, create = false) {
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
    const row = JSON.parse(await readFile(file, "utf8")) as RecordDto;
    if (row.id !== id || row.revision !== rev || !Object.hasOwn(states, row.state))
      throw new AppError(409, "任务记录版本无效");
    rows.push(row);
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
  const dir = await storage(root, true);
  if (!dir) throw new AppError(500, "本地记录目录不可用");
  const old = body.id ? (await list(dir)).find((row) => row.id === body.id) : undefined;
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
        const dir = await storage(root);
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
