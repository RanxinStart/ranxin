import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { Entry, Registry } from "../../../../shared/registry.ts";
import { AppError } from "../../error.ts";

type Catalog = Record<string, unknown[]>;
const roots = ["projects", "experiments", "packages", "clients"];
const namePattern = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const reserved =
  /^(?:con|prn|aux|nul|com\d|lpt\d|node_modules|target|dist|build|out|vendor|coverage)$/i;
const validName = (s: string) => namePattern.test(s) && !reserved.test(s);
function validDir(dir: string, existing: boolean) {
  const parts = dir.split("/");
  return (
    parts.every(validName) &&
    ((existing && parts.length === 1) ||
      (parts.length === 2 &&
        [...roots, ...(existing ? ["apps", "infra"] : [])].includes(parts[0] ?? "")))
  );
}
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function parse(v: unknown, existing: boolean): Entry {
  if (!record(v) || typeof v.dir !== "string" || !validDir(v.dir, existing))
    throw new AppError(400, "项目路径不在允许的工作区目录内");
  function field(raw: unknown, max: number, required = false) {
    if (
      typeof raw !== "string" ||
      raw.length > max ||
      (required && !raw.trim()) ||
      /[\p{Cc}\p{Cf}]/u.test(raw.replace(/\n/g, ""))
    )
      throw new AppError(400, "请检查项目名称、分类及内容长度");
    return raw.trim();
  }
  const { priority, state, deployable, todos } = v;
  const domain = field(v.domain, 253);
  if (domain && !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain))
    throw new AppError(400, "请填写域名，不包含协议、端口或路径");
  if (
    typeof priority !== "number" ||
    ![0, 1, 2].includes(priority) ||
    (state !== "active" && state !== "paused" && state !== "archived") ||
    typeof deployable !== "boolean" ||
    !Array.isArray(todos) ||
    todos.length > 40
  )
    throw new AppError(400, "优先级、状态、部署信息或待办格式无效");
  return {
    dir: v.dir,
    name: field(v.name, 80, true),
    category: field(v.category, 30, true),
    description: field(v.description, 1000),
    priority,
    state,
    domain,
    deployable,
    todos: todos.map((t) => field(t, 150, true)),
  };
}
const stat = (p: string) => lstatSync(p, { throwIfNoEntry: false });
function folder(parent: string, slug: string, create: boolean) {
  const path = join(parent, slug);
  if (!stat(path) && create) mkdirSync(path);
  if (!stat(path)?.isDirectory()) throw new AppError(409, "目录不存在或为链接，请核对工作区");
  if (stat(join(path, ".git"))) throw new AppError(409, "存在独立 Git，请先核对来源与历史");
  return path;
}
function source(root: string) {
  const path = join(root, "projects.json");
  const info = stat(path);
  if (!info?.isFile() || info.size > 2097152) throw new AppError(409, "登记表缺失、过大或为链接");
  const raw = readFileSync(path, "utf8");
  try {
    const catalog: unknown = JSON.parse(raw);
    if (!record(catalog) || !Object.values(catalog).every(Array.isArray)) throw new Error();
    return {
      catalog: catalog as Catalog,
      path,
      revision: createHash("sha256").update(raw).digest("hex"),
    };
  } catch {
    throw new AppError(409, "登记表格式异常，请核对 projects.json");
  }
}
function toEntries(catalog: Catalog) {
  return Object.entries(catalog).map(
    ([dir, [priority, name, category = "工程", state = "active", extra]]) => {
      const {
        description = "",
        domain = "",
        deployable = false,
        todos = [],
      } = record(extra) ? extra : {};
      return parse(
        { dir, priority, name, category, state, description, domain, deployable, todos },
        true,
      );
    },
  );
}
export function readRegistry(root: string): Registry {
  const { catalog, revision } = source(root);
  const entries = toEntries(catalog);
  const candidates: string[] = [];
  for (const group of roots) {
    const path = join(root, group);
    if (!stat(path)?.isDirectory() || stat(join(path, ".git"))) continue;
    for (const child of readdirSync(path, { withFileTypes: true })) {
      const dir = group + "/" + child.name;
      if (
        child.isDirectory() &&
        validName(child.name) &&
        !Object.hasOwn(catalog, dir) &&
        !stat(join(path, child.name, ".git"))
      )
        candidates.push(dir);
    }
  }
  return {
    entries: entries.sort((a, b) => a.priority - b.priority),
    candidates: candidates.sort(),
    revision,
  };
}
// No user-controlled executable, filename or source outside the registered roots.
function verifyTree(base: string) {
  const dirs = [base];
  let count = 0;
  while (dirs.length) {
    const dir = dirs.pop();
    if (!dir) break;
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (++count > 50000) throw new AppError(409, "目录过大，请先核对源码范围");
      if (item.name.toLowerCase() === ".git" || item.isSymbolicLink())
        throw new AppError(409, "目录包含独立 Git 或链接，请先核对内容");
      if (item.isDirectory() && !reserved.test(item.name)) dirs.push(join(dir, item.name));
    }
  }
}
export function writeRegistry(root: string, body: unknown) {
  if (
    !record(body) ||
    !["edit", "register", "create"].includes(typeof body.action === "string" ? body.action : "")
  )
    throw new AppError(400, "无效操作");
  const { action } = body;
  const item = parse(body.entry, action === "edit");
  const { catalog, path, revision } = source(root);
  if (body.revision !== revision) throw new AppError(409, "项目登记表已变化，请重新载入后再保存");
  const { dir, name, category, priority, state, ...meta } = item;
  const prior = catalog[dir];
  if (Object.hasOwn(catalog, dir) !== (action === "edit"))
    throw new AppError(409, "项目已登记或已移除，请重新载入");
  toEntries(catalog);
  const parts = dir.split("/");
  const slug = parts.pop();
  if (!slug) throw new AppError(400, "无效目录");
  const parent = parts.reduce((base, s) => folder(base, s, action === "create"), root);
  const target = join(parent, slug);
  if (action === "create") {
    if (stat(target)) throw new AppError(409, "目录已存在，可通过登记加入工作区");
  } else {
    folder(parent, slug, false);
    if (action === "register") verifyTree(target);
  }
  catalog[dir] = [
    priority,
    name,
    category,
    state,
    { ...(record(prior?.[4]) ? prior[4] : {}), ...meta },
    ...(prior?.slice(5) ?? []),
  ];
  const serialized = JSON.stringify(catalog, null, 2) + "\n";
  if (Buffer.byteLength(serialized) > 2097152) throw new AppError(413, "登记表已达 2 MiB 上限");
  const tmp = path + "." + randomUUID() + ".tmp";
  const local = folder(folder(root, "workbench", true), ".local", true);
  const audit = join(folder(local, "workspace", true), "registry.jsonl");
  const check = stat(audit);
  if (check && (!check.isFile() || check.nlink !== 1)) throw new AppError(409, "审计文件不安全");
  const id = randomUUID();
  const log = (result: string) =>
    appendFileSync(
      audit,
      JSON.stringify({ at: new Date().toISOString(), id, action, dir, state, result }) + "\n",
    );
  let created = false,
    readme = false;
  try {
    log("started");
    writeFileSync(tmp, serialized, { flag: "wx" });
    if (action === "create") {
      mkdirSync(target);
      created = true;
      writeFileSync(join(target, "README.md"), "# " + slug + "\n", { flag: "wx" });
      readme = true;
    }
    if (source(root).revision !== revision) throw new AppError(409, "登记表同时被修改，请重新载入");
    renameSync(tmp, path);
  } catch (error) {
    if (stat(tmp)?.isFile()) unlinkSync(tmp);
    if (created && stat(target)?.isDirectory()) {
      if (readme) unlinkSync(join(target, "README.md"));
      try {
        rmdirSync(target);
      } catch {
        /* Preserve any files added concurrently. */
      }
    }
    log("failed");
    if (error instanceof AppError) throw error;
    throw new AppError(409, "写入失败，请检查目录占用和写权限");
  }
  log("saved");
  return readRegistry(root);
}
