import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { canonicalPath } from "../../../../../scripts/layout.mjs";
import { AppError } from "../../error.ts";

const exec = promisify(execFile);
const suffix = ".baseline.json";
const valid = /^[a-zA-Z0-9_-]{1,50}$/;
interface Snapshot {
  at: string;
  head: string;
  files: Record<string, string>;
}
function visible(path: string) {
  return !!path && !/(^|\/)\.|secret|credential|\.pem$|\.key$|[:\\\0]/i.test(path);
}
async function folder(root: string) {
  let dir = root;
  for (const part of ["workbench", ".local", "workspace"]) {
    dir = join(dir, part);
    const stat = await lstat(dir).catch(() => null);
    if (!stat) return;
    if (!stat.isDirectory()) throw new AppError(400, "基线目录不能是链接");
  }
  return dir;
}
export async function list(root: string) {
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
async function load(root: string, name: string): Promise<Snapshot> {
  if (!valid.test(name)) throw new AppError(400, "无效基线名称");
  const dir = await folder(root);
  if (!dir) throw new AppError(404, "未找到基线");
  const path = join(dir, name + suffix);
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isFile() || stat.size > 16 * 1024 * 1024)
    throw new AppError(404, "基线不存在或超出限制");
  const data = JSON.parse(await readFile(path, "utf8"));
  if (
    !/^[0-9a-f]{40,64}$/.test(data.head) ||
    !Number.isFinite(Date.parse(data.at)) ||
    !data.files ||
    typeof data.files !== "object" ||
    Array.isArray(data.files)
  )
    throw new AppError(422, "基线格式异常");
  return {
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
  const paths = (await git("ls-files", "-z", "--cached", "--others", "--exclude-standard"))
    .split("\0")
    .filter(visible);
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
      if (!ok) continue;
      const full = join(root, name);
      const st = await lstat(full).catch(() => null);
      if (!st?.isFile()) continue;
      files[name] =
        st.size > 2e6
          ? st.size + ":" + st.mtimeMs
          : createHash("sha256")
              .update(await readFile(full))
              .digest("hex");
    }
  }
  await Promise.all(Array.from({ length: 8 }, collect));
  return { at: new Date().toISOString(), head, files };
}
export async function compare(root: string, base: string, target = "") {
  const before = await load(root, base);
  const after = target ? await load(root, target) : await snapshot(root);
  const projects = Object.keys(
    JSON.parse(await readFile(join(root, "projects.json"), "utf8")),
  ).filter((p) =>
    /^(?:(?:clients|packages|projects|experiments|apps|infra)\/)?[a-z0-9_-]+$/.test(p),
  );
  const files = [...new Set([...Object.keys(before.files), ...Object.keys(after.files)])]
    .filter((p) => visible(p) && before.files[p] !== after.files[p])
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
    affected,
    files,
    changes,
    checks,
  };
}
