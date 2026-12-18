import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { link, lstat, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { canonicalPath } from "../../../../../scripts/layout.mjs";
import {
  insertLocalRecord,
  withLocalRecords,
} from "../../../../../scripts/workbench-record-store.mts";
import { AppError } from "../../error.ts";

const exec = promisify(execFile);
const suffix = ".baseline.json";
const valid = /^[a-zA-Z0-9_-]{1,50}$/;
const maxBytes = 16 * 1024 * 1024;
interface Coverage {
  skipped: number;
  links: number;
  metadataOnly: number;
}
interface Snapshot {
  at: string;
  head: string;
  files: Record<string, string>;
  coverage?: Coverage;
}
function legacyVisible(path: string) {
  return !!path && !/(^|\/)\.|secret|credential|\.pem$|\.key$|[:\\\0]/i.test(path);
}
function visible(path: string) {
  if (!path || /[:\\]|^\/|\/\/|\/$/.test(path) || /\p{Cc}/u.test(path)) return false;
  // Only allow known public dotfiles and source locations with sensitive-looking names.
  if (path === ".cnb.yml") return true;
  if (/(^|\/)\./.test(path))
    return (
      /^(?:[^./][^/]*\/)*\.(?:gitignore|gitattributes|dockerignore|editorconfig|gitkeep)$/.test(
        path,
      ) && !/secret|credential/i.test(path)
    );
  if (
    /(^|\/)(id_(rsa|dsa|ecdsa|ed25519)|auth\.json|service[-_]?account[^/]*\.json)(\.|\/|$)|\.(env|pem|key|p12|pfx|jks|keystore|der|kdbx|ppk)(\.|$)/i.test(
      path,
    )
  )
    return false;
  if (
    /(^|\/)(passwords?|tokens?|private[-_]?keys?|api[-_]?keys?)(\.|\/|$)/i.test(path) &&
    !/\/src\/.*\.(ts|rs|css|vue)$/.test(path)
  )
    return false;
  if (!/secret|credential/i.test(path)) return true;
  return (
    path === "docs/standards/secrets-management.md" ||
    /^apps\/ranxin-control\/web\/src\/(?:types\/credentials\.ts|components\/mcp\/ServiceCredentialReferences\.vue|popup\/credentials\/[\w-]+\.vue)$/.test(
      path,
    )
  );
}
async function folder(root: string, create = false) {
  let dir = root;
  for (const part of ["workbench", ".local", "workspace"]) {
    dir = join(dir, part);
    if (create)
      await mkdir(dir).catch((error) => {
        if (error.code !== "EEXIST") throw error;
      });
    const stat = await lstat(dir).catch(() => null);
    if (!stat) return;
    if (!stat.isDirectory()) throw new AppError(400, "基线目录不能是链接");
  }
  return dir;
}
export async function begin(root: string, name = `task-${randomUUID()}`) {
  if (!valid.test(name)) throw new AppError(400, "无效基线名称");
  const data = await snapshot(root);
  const text = `${JSON.stringify(data, null, 2)}\n`;
  if (Buffer.byteLength(text) > maxBytes) throw new AppError(413, "基线超出大小限制");
  const stored = withLocalRecords(root, (db) =>
    insertLocalRecord(db, "baseline", {
      id: name,
      revision: 1,
      at: Date.parse(data.at),
      scope: "",
      body: text,
    }),
  );
  if (stored === false) throw new AppError(409, "同名基线已存在，请使用新名称或省略名称");
  if (stored === undefined) {
    const dir = await folder(root, true);
    if (!dir) throw new AppError(404, "找不到基线目录");
    const temp = join(dir, `${randomUUID()}.tmp`);
    await writeFile(temp, text, { flag: "wx", mode: 0o600 });
    try {
      // A hard link publishes a complete snapshot without replacing a concurrent writer.
      await link(temp, join(dir, name + suffix));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST")
        throw new AppError(409, "同名基线已存在，请使用新名称或省略名称");
      throw error;
    } finally {
      await unlink(temp);
    }
  }
  return {
    name,
    at: data.at,
    head: data.head,
    count: Object.keys(data.files).length,
    coverage: data.coverage,
  };
}
export async function remove(root: string, name: string) {
  if (!valid.test(name)) throw new AppError(400, "请指定要移除的基线名称");
  const deleted = withLocalRecords(
    root,
    (db) => db.query("DELETE FROM records WHERE kind='baseline' AND id=?").run(name).changes,
  );
  if (deleted !== undefined) {
    if (!deleted) throw new AppError(404, "未找到基线");
    return;
  }
  const dir = await folder(root);
  if (!dir) throw new AppError(404, "未找到基线");
  await unlink(join(dir, name + suffix));
}
export async function list(root: string) {
  const stored = withLocalRecords(root, (db) =>
    db
      .query<{ name: string; time: number }, []>(
        "SELECT id AS name,at AS time FROM records WHERE kind='baseline' ORDER BY at DESC,id",
      )
      .all(),
  );
  if (stored) return stored;
  const dir = await folder(root);
  if (!dir) return [];
  const items = [];
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const name = file.name.slice(0, -suffix.length);
    if (!file.isFile() || !file.name.endsWith(suffix) || !valid.test(name)) continue;
    items.push({ name, time: (await lstat(join(dir, file.name))).mtimeMs });
  }
  return items.sort((a, b) => b.time - a.time);
}
export function* baselineRecords(dir: string) {
  for (const file of readdirSync(dir)) {
    const id = file.slice(0, -suffix.length);
    if (!file.endsWith(suffix) || !valid.test(id)) continue;
    const path = join(dir, file);
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > maxBytes)
      throw new AppError(409, "旧基线不安全，未迁移");
    const body = readFileSync(path, "utf8");
    const data = parseSnapshot(body);
    yield { id, revision: 1, at: Date.parse(data.at), scope: "", body };
  }
}
export async function legacyBaselineDirectory(root: string) {
  return folder(root);
}
async function load(root: string, name: string): Promise<Snapshot> {
  if (!valid.test(name)) throw new AppError(400, "无效基线名称");
  const stored = withLocalRecords(root, (db) =>
    db
      .query<{ body: string }, [string]>("SELECT body FROM records WHERE kind='baseline' AND id=?")
      .get(name),
  );
  if (stored !== undefined) {
    if (!stored) throw new AppError(404, "未找到基线");
    return parseSnapshot(stored.body);
  }
  const dir = await folder(root);
  if (!dir) throw new AppError(404, "未找到基线");
  const path = join(dir, name + suffix);
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isFile() || stat.nlink !== 1 || stat.size > maxBytes)
    throw new AppError(404, "基线不存在或超出限制");
  return parseSnapshot(await readFile(path, "utf8"));
}
function parseSnapshot(body: string): Snapshot {
  if (Buffer.byteLength(body) > maxBytes) throw new AppError(413, "基线超出大小限制");
  let data: Snapshot;
  try {
    data = JSON.parse(body);
  } catch {
    throw new AppError(422, "基线无法解析");
  }
  if (
    !data ||
    typeof data.head !== "string" ||
    !/^[0-9a-f]{40,64}$/.test(data.head) ||
    !Number.isFinite(Date.parse(data.at)) ||
    !data.files ||
    typeof data.files !== "object" ||
    Array.isArray(data.files)
  )
    throw new AppError(422, "基线格式异常");
  const coverage = data.coverage;
  if (
    coverage &&
    (coverage.metadataOnly > Object.keys(data.files).length ||
      ![coverage.skipped, coverage.links, coverage.metadataOnly].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      ))
  )
    throw new AppError(422, "基线覆盖范围异常");
  return {
    coverage: coverage
      ? { skipped: coverage.skipped, links: coverage.links, metadataOnly: coverage.metadataOnly }
      : undefined,
    head: data.head,
    at: new Date(data.at).toISOString(),
    files: Object.assign(Object.create(null), data.files),
  };
}
export async function snapshot(root: string): Promise<Snapshot> {
  const git = async (...args: string[]) =>
    (
      await exec("git", args, {
        cwd: root,
        maxBuffer: 32 * 1024 * 1024,
        timeout: 15000,
        windowsHide: true,
      })
    ).stdout;
  const head = (await git("rev-parse", "HEAD")).trim();
  const entries = (await git("ls-files", "-z", "--cached", "--others", "--exclude-standard"))
    .split("\0")
    .filter(Boolean);
  const paths = entries.filter(visible);
  const coverage = { skipped: entries.length - paths.length, links: 0, metadataOnly: 0 };
  const files: Record<string, string> = Object.create(null);
  const folders = new Map<string, Promise<boolean>>();
  let index = 0;
  async function collect() {
    while (index < paths.length) {
      const name = paths[index++];
      if (!name) continue;
      const parts = name.split("/");
      let path = root,
        ok = true;
      for (const part of parts.slice(0, -1)) {
        path = join(path, part);
        if (!folders.has(path))
          folders.set(
            path,
            lstat(path)
              .then((s) => s.isDirectory())
              .catch(() => false),
          );
        if (!(await folders.get(path))) {
          ok = false;
          break;
        }
      }
      if (!ok) {
        coverage.links++;
        continue;
      }
      const full = join(root, name);
      const st = await lstat(full).catch(() => null);
      if (!st) continue;
      if (!st.isFile() || st.nlink !== 1) {
        coverage.links++;
        continue;
      }
      if (st.size > 2e6) coverage.metadataOnly++;
      files[name] =
        st.size > 2e6
          ? st.size + ":" + st.mtimeMs
          : createHash("sha256")
              .update(await readFile(full))
              .digest("hex");
    }
  }
  await Promise.all(Array.from({ length: 8 }, collect));
  return { at: new Date().toISOString(), head, files, coverage };
}
export async function compare(root: string, base: string, target = "") {
  const before = await load(root, base);
  const after = target ? await load(root, target) : await snapshot(root);
  const registry = join(root, "projects.json");
  const stat = await lstat(registry);
  if (!stat.isFile() || stat.nlink !== 1) throw new AppError(400, "项目登记表不能是链接");
  const projects = Object.keys(JSON.parse(await readFile(registry, "utf8"))).filter((p) =>
    /^(?:(?:clients|packages|projects|experiments|apps|infra)\/)?[a-z0-9_-]+$/.test(p),
  );
  const legacy = !before.coverage || !after.coverage;
  const limitations = [
    "仅比较 Git 已跟踪及未忽略的工作树文件，无法识别仅暂存变化或区分并发任务作者。",
    "隐藏及敏感路径、链接等可能跳过，超过 2 MB 的文件仅比较大小和修改时间。",
  ];
  if (legacy)
    limitations.push("含旧版快照，仅比较新旧版本共同覆盖的路径。请新建基线获取完整范围。");
  const files = [...new Set([...Object.keys(before.files), ...Object.keys(after.files)])]
    .filter(
      (p) => visible(p) && (!legacy || legacyVisible(p)) && before.files[p] !== after.files[p],
    )
    .sort();
  const changes = files.map((path) => ({
    path,
    project:
      projects.find((p) => canonicalPath(path).startsWith(p + "/")) ??
      projects.find((p) => path.startsWith(p + "/")) ??
      ".",
    status: !(path in before.files) ? "A" : !(path in after.files) ? "D" : "M",
  }));
  const affected = [...new Set(changes.map((c) => c.project))];
  const checks = [
    ...new Set(affected.map((p) => (p === "." ? "bun run project:check" : "bun run check " + p))),
  ];
  return {
    since: before.at,
    until: after.at,
    from: before.head,
    to: after.head,
    coverage: { before: before.coverage ?? null, after: after.coverage ?? null },
    recorded: { before: Object.keys(before.files).length, after: Object.keys(after.files).length },
    limitations,
    affected,
    files,
    changes,
    checks,
  };
}
