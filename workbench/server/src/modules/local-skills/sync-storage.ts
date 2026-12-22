import { createHash } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { readOnlineSkillTags } from "../../../../shared/local-skills.ts";
import type { OnlineRelease } from "./sync-client.ts";

const manifestName = ".ranxin-sync.json";
const source = "https://skill.ranxin.cc";
const maxTotal = 32 * 1024 * 1024;
const maxFile = 8 * 1024 * 1024;
type Files = Record<string, string>;
type Manifest = OnlineRelease & { source: string; files: Files };

export async function present(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
}

export async function ensurePlainDirectory(base: string, name: string) {
  const path = join(base, name);
  if (!(await present(path)))
    await mkdir(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
  const stat = await lstat(path);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(path)) !== path)
    throw Error("技能库目录存在链接或无效路径。");
  return path;
}
export async function skillLibrary(root: string) {
  const base = await realpath(root);
  const library = await ensurePlainDirectory(base, "library");
  return ensurePlainDirectory(library, "ranxin-skill");
}

function safeSegment(name: string) {
  return (
    /^[A-Za-z0-9_.-]{1,100}$/.test(name) &&
    !name.startsWith(".") &&
    !name.endsWith(".") &&
    !/^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/i.test(name)
  );
}

async function inspectTree(
  directory: string,
  mode: "prepared" | "installed",
  destination?: string,
) {
  if (!(await lstat(directory)).isDirectory() || (await realpath(directory)) !== directory)
    throw Error("技能目录不安全");
  const files: Files = Object.create(null) as Files;
  const names = new Set<string>();
  let total = 0;
  let entries = 0;
  async function visit(path: string, prefix: string) {
    const listed = await readdir(path, { withFileTypes: true });
    for (const item of listed.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!prefix && item.name === (mode === "prepared" ? ".package.skill" : manifestName))
        continue;
      const rel = prefix ? `${prefix}/${item.name}` : item.name;
      const full = join(path, item.name);
      if (
        !safeSegment(item.name) ||
        rel.length > 240 ||
        ++entries > 256 ||
        names.has(rel.toLowerCase())
      )
        throw Error("技能包包含非允许路径或过多文件");
      names.add(rel.toLowerCase());
      const stat = await lstat(full);
      if (stat.isSymbolicLink() || (await realpath(full)) !== full) throw Error("技能包包含链接");
      if (stat.isDirectory()) {
        if (destination) await mkdir(join(destination, ...rel.split("/")));
        await visit(full, rel);
      } else {
        if (
          !stat.isFile() ||
          stat.nlink !== 1 ||
          stat.size > maxFile ||
          total + stat.size > maxTotal ||
          (mode === "prepared" && rel.toLowerCase() === "config/config.json")
        )
          throw Error("技能包包含非允许文件或超限内容");
        const data = await readFile(full);
        if (data.length !== stat.size) throw Error("技能文件在同步期间发生变化");
        total += data.length;
        files[rel] = createHash("sha256").update(data).digest("hex");
        if (destination)
          await writeFile(join(destination, ...rel.split("/")), data, { flag: "wx" });
      }
    }
  }
  await visit(directory, "");
  if (!Object.hasOwn(files, "SKILL.md")) throw Error("技能包缺少 SKILL.md");
  return files;
}

export async function readSyncManifest(
  directory: string,
  name: string,
): Promise<Manifest | undefined> {
  try {
    const file = join(directory, manifestName);
    const stat = await lstat(file);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.size > 96 * 1024 ||
      (await realpath(file)) !== file
    )
      return;
    const value = JSON.parse(await readFile(file, "utf8")) as Partial<Manifest>;
    if (
      !value ||
      value.source !== source ||
      value.name !== name ||
      typeof value.version !== "string" ||
      !/^\d+\.\d+\.\d+$/.test(value.version) ||
      typeof value.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(value.sha256) ||
      !value.files ||
      typeof value.files !== "object" ||
      Array.isArray(value.files) ||
      !Object.hasOwn(value.files, "SKILL.md") ||
      !Object.values(value.files).every(
        (hash) => typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash),
      )
    )
      return;
    const { tags, ...manifest } = value;
    const onlineTags = readOnlineSkillTags(tags);
    return { ...manifest, ...(onlineTags ? { tags: onlineTags } : {}) } as Manifest;
  } catch {
    return;
  }
}

function equalFiles(a: Files, b: Files) {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && a[key] === b[key])
  );
}

async function refreshTags(library: string, target: string, manifest: Manifest, tags: string[]) {
  const temporary = await mkdtemp(join(library, ".sync-tags-"));
  const file = join(temporary, manifestName);
  try {
    await writeFile(file, JSON.stringify({ ...manifest, tags }, null, 2), { flag: "wx" });
    await rename(file, join(target, manifestName));
  } finally {
    await rm(file, { force: true });
    await rmdir(temporary);
  }
}

export async function syncRelease(
  library: string,
  release: OnlineRelease,
  prepare: () => Promise<string>,
) {
  const target = join(library, release.name);
  const existing = await present(target);
  const old = existing ? await readSyncManifest(target, release.name) : undefined;
  if (existing) {
    if (
      !existing.isDirectory() ||
      existing.isSymbolicLink() ||
      (await realpath(target)) !== target ||
      !old
    )
      return { outcome: "skipped" as const, reason: "本地已有同名技能，未覆盖。" };
    const actual = await inspectTree(target, "installed").catch(() => undefined);
    if (!actual || !equalFiles(actual, old.files))
      return { outcome: "skipped" as const, reason: "本地技能有修改，未覆盖。" };
    if (old.sha256 === release.sha256 && old.version === release.version) {
      if (release.tags === undefined || JSON.stringify(release.tags) === JSON.stringify(old.tags))
        return { outcome: "unchanged" as const };
      // 线上可以只改标签、而不发新版本；此时只换本地清单、不重新下载或覆盖技能文件。
      await refreshTags(library, target, old, release.tags);
      return { outcome: "updated" as const };
    }
  }
  const prepared = await prepare();
  const stage = await mkdtemp(join(library, ".sync-stage-"));
  let backup: string | undefined;
  try {
    const files = await inspectTree(prepared, "prepared", stage);
    // 老版本线上接口未返回标签不等于清空；标签归属技能，而非某个发布版。
    const tags = release.tags ?? old?.tags;
    const manifest: Manifest = { ...release, ...(tags ? { tags } : {}), source, files };
    await writeFile(join(stage, manifestName), JSON.stringify(manifest, null, 2), { flag: "wx" });
    if (old) {
      const current = await readSyncManifest(target, release.name);
      const actual = await inspectTree(target, "installed").catch(() => undefined);
      if (
        !current ||
        current.sha256 !== old.sha256 ||
        current.version !== old.version ||
        !actual ||
        !equalFiles(actual, old.files)
      )
        return { outcome: "skipped" as const, reason: "同步期间本地技能发生变化，未覆盖。" };
      const backupRoot = await mkdtemp(join(library, ".sync-backup-"));
      backup = join(backupRoot, release.name);
      await rename(target, backup);
    } else if (await present(target))
      return { outcome: "skipped" as const, reason: "同步期间出现同名技能，未覆盖。" };
    try {
      await rename(stage, target);
    } catch (error) {
      if (backup && !(await present(target))) await rename(backup, target);
      throw error;
    }
    return { outcome: old ? ("updated" as const) : ("copied" as const) };
  } finally {
    // 只清理本次创建的临时目录；旧版本备份保留，避免损失用户数据。
    if (await present(stage)) await rm(stage, { recursive: true, force: true });
  }
}
