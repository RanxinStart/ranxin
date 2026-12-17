import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { validCwd } from "../../../../../scripts/engineering.mts";
import { DESKTOP_PORT } from "../../../../shared/ports.ts";
import { AppError } from "../../error.ts";
import { localUrl } from "./health.ts";

export type Entry = {
  id: string;
  name: string;
  path: string;
  port: number;
  kind: "vite" | "watch" | "python" | "bun" | "health";
  url?: string;
  entry: string;
  project: string;
  externalId?: string;
  externalName?: string;
};
function inside(root: string, path: string) {
  const rel = relative(root, path);
  return !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}
function directory(path: string) {
  try {
    if (!isAbsolute(path) || /^[/\\]{2}/.test(path)) throw Error();
    const real = realpathSync.native(path);
    if (statSync(real).isDirectory()) return real;
  } catch {}
  throw new AppError(400, "请填写现有的本机目录绝对路径");
}
export function catalog(root: string, base = join(homedir(), ".ranxin", "services")) {
  const home = join(base, createHash("sha256").update(resolve(root)).digest("hex").slice(0, 16));
  const file = join(home, "services.json");
  function mine() {
    const data = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
    const dirs = new Set(Object.keys(data));
    for (const d of readdirSync(root, { withFileTypes: true })) {
      if (
        !d.isDirectory() ||
        !/^\w[\w-]*$/.test(d.name) ||
        ["node_modules", "scripts", "docs", "dist", "target"].includes(d.name)
      )
        continue;
      if (
        ["package.json", "Cargo.toml", "pyproject.toml", "go.mod", "requirements.txt"].some(
          (marker) => existsSync(join(root, d.name, marker)),
        )
      )
        dirs.add(d.name);
    }
    for (const group of ["apps", "infra", "clients", "projects", "packages", "experiments"]) {
      try {
        for (const d of readdirSync(validCwd(root, group), { withFileTypes: true })) {
          if (d.isDirectory() && /^[\w-]+$/.test(d.name)) dirs.add(group + "/" + d.name);
        }
      } catch {}
    }
    return [...dirs].flatMap((dir) => {
      if (data[dir]?.[3] === "archived" || ["scripts", "docs"].includes(dir)) return [];
      try {
        const path = directory(validCwd(root, dir));
        if (inside(realpathSync.native(root), path))
          return [{ dir, name: String(data[dir]?.[1] || dir), path }];
      } catch {}
      return [];
    });
  }
  function read(): Entry[] {
    return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
  }
  function save(rows: Entry[]) {
    mkdirSync(home, { recursive: true });
    const tmp = file + "." + randomUUID();
    writeFileSync(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
    renameSync(tmp, file);
  }
  function audit(action: string, id: string) {
    mkdirSync(home, { recursive: true });
    appendFileSync(
      join(home, "events.jsonl"),
      JSON.stringify({ at: new Date(), action, id }) + "\n",
    );
  }
  function check(row: Entry) {
    const path = directory(row.path);
    const repo = realpathSync.native(root);
    const owner = row.project && mine().find((p) => p.dir === row.project);
    if (
      path !== row.path ||
      (row.project ? !owner || !inside(owner.path, path) : inside(repo, path) || inside(path, repo))
    )
      throw new AppError(400, "目录归属不符，Ranxin 内的服务请从我的项目添加");
    if (
      row.kind === "python" &&
      (!/^[\w-]+\.py$/.test(row.entry) ||
        !existsSync(join(path, row.entry)) ||
        !statSync(join(path, row.entry)).isFile() ||
        !inside(path, realpathSync.native(join(path, row.entry))))
    )
      throw new AppError(400, "请填写该目录内的 Python 入口文件名");
    if (row.kind === "bun") {
      try {
        if (!owner || !/^index\.(ts|js)$/.test(row.entry)) throw Error();
        const dir = relative(owner.path, path).split(sep).join("/");
        const permitted =
          row.project === "workbench"
            ? /^projects\/[a-z0-9-]+\/service$/.test(dir)
            : dir === "service";
        if (!permitted || validCwd(owner.path, dir) !== path) throw Error();
        const entry = lstatSync(join(path, row.entry));
        if (!entry.isFile() || entry.nlink !== 1) throw Error();
      } catch {
        throw new AppError(400, "Bun 仅允许仓内项目 service 目录下非链接的 index.ts 或 index.js");
      }
    }
    return path;
  }
  function add(input: Record<string, unknown>) {
    const { name, path, kind, project = "", entry = "" } = input;
    if (
      Object.keys(input).some(
        (k) =>
          ![
            "action",
            "name",
            "path",
            "kind",
            "project",
            "entry",
            "port",
            "externalName",
            "externalId",
            "url",
          ].includes(k),
      )
    )
      throw new AppError(400, "登记不允许附加参数");
    const url = kind === "health" ? localUrl(input.url) : undefined;
    const port = input.port ?? (url && Number(url.port));
    if (url && port !== Number(url.port)) throw new AppError(400, "健康地址端口与登记不一致");
    if ((port === 8058 || port === 3258) && existsSync(join(home, "sczq.json")))
      throw new AppError(409, "SCZQ 已登记该端口");
    if (
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 70 ||
      typeof path !== "string" ||
      typeof project !== "string" ||
      typeof entry !== "string" ||
      typeof port !== "number" ||
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535 ||
      [4311, 4320, DESKTOP_PORT, 4531, 4532, 4533, 4534, 4535, 4536].includes(port) ||
      !["vite", "python", "bun", "watch", "health"].includes(String(kind)) ||
      typeof kind !== "string"
    )
      throw new AppError(400, "请检查名称、类型和端口（1024–65535，避开工作台保留端口）");
    const rows = read();
    if (rows.some((r) => r.port === port)) throw new AppError(409, "该端口已有登记");
    // External groups are explicit. A legacy record owns its own group until the
    // user chooses it when adding another service. Never infer ownership by path.
    const { externalId = "", externalName = "" } = input;
    if (
      typeof externalId !== "string" ||
      typeof externalName !== "string" ||
      externalName.length > 70 ||
      (project && (externalId || externalName))
    )
      throw new AppError(400, "分组参数无效");
    const parent = rows.find((r) => !r.project && (r.externalId ?? r.id) === externalId);
    if (externalId && !parent) throw new AppError(409, "所选外部项目已移除，请刷新");
    const row: Entry = {
      id: randomUUID(),
      name: name.trim(),
      path: directory(path.trim()),
      port,
      kind: kind as Entry["kind"],
      entry: kind === "python" || kind === "bun" ? entry : "",
      ...(url ? { url: url.href } : {}),
      project,
    };
    if (!project) {
      row.externalId = parent?.externalId ?? parent?.id ?? row.id;
      row.externalName = parent?.externalName ?? parent?.name ?? (externalName.trim() || row.name);
    }
    if (kind === "bun" && (relative(path.trim(), row.path) || input.url !== undefined))
      throw new AppError(400, "Bun 服务须指定实际目录，不接受别名或额外网址");
    check(row);
    save([...rows, row]);
    audit("add", row.id);
    return row;
  }
  return {
    home,
    mine,
    read,
    check,
    add,
    audit,
    remove(id: string) {
      save(read().filter((r) => r.id !== id));
      audit("remove", id);
    },
  };
}
