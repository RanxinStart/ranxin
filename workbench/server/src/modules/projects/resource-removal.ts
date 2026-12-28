import { createHash, randomUUID } from "node:crypto";
import {
  type BigIntStats,
  closeSync,
  constants,
  copyFileSync,
  fstatSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { AppError } from "../../error.ts";
import type { Artifact } from "../../lib/manifest.ts";
import { assertProjectId, safePath } from "../../lib/paths.ts";
import { readVersionGroups } from "../../lib/versioning.ts";
import { parseView } from "./creative-view.ts";
import { projectDirectory, withWriteLock } from "./mutations.ts";
import { type RecycleFile, recycleInExplorer } from "./recycle.ts";
import { referencesTo, sameFile, statEntry, verifiedArtifactPath } from "./removal-references.ts";

export type RemovalMode = "recycle" | "missing";
export interface RemovalPreview {
  id: string;
  path: string;
  title: string;
  selected: boolean;
  historicalReferences: string[];
  mode: RemovalMode;
  revision: string;
}

type Json = Record<string, unknown>;
type MetadataName = "manifest.json" | "creative-view.json" | "version-groups.json";
type Document = { name: MetadataName; file: string; before: Buffer | null };
type Update = Document & { before: Buffer; after: Buffer };
type Target = { artifact: Artifact; file: string; stat?: BigIntStats };
type Plan = {
  root: string;
  dir: string;
  projectId: string;
  mode: RemovalMode;
  targets: Target[];
  documents: Document[];
  updates: Update[];
  historicalReferences: string[];
  revision: string;
};

function record(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new AppError(409, "项目登记配置无效，未修改文件");
  }
  return value as Json;
}

function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new AppError(409, "项目登记配置无效，未修改文件");
  return value;
}

function readDocument(file: string): Buffer | null {
  const stat = statEntry(file);
  if (!stat) return null;
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1n ||
    stat.size > 64n * 1024n ** 2n
  ) {
    throw new AppError(409, "项目登记不是可安全更新的普通文件");
  }
  const fd = openSync(file, "r");
  try {
    if (!sameFile(stat, fstatSync(fd, { bigint: true }))) {
      throw new AppError(409, "项目登记在读取期间变化，请刷新后重试");
    }
    const data = readFileSync(fd);
    if (BigInt(data.length) !== stat.size || !sameFile(stat, statEntry(file))) {
      throw new AppError(409, "项目登记在读取期间变化，请刷新后重试");
    }
    return data;
  } finally {
    closeSync(fd);
  }
}

function getDocument(dir: string, name: MetadataName): Document {
  const file = safePath(dir, name);
  return { name, file, before: readDocument(file) };
}

function decode(bytes: Buffer): Json {
  try {
    return record(JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/u, "")));
  } catch {
    throw new AppError(409, "项目登记配置无效，未修改文件");
  }
}

function encode(value: unknown) {
  return Buffer.from(JSON.stringify(value, null, 2) + "\n");
}

function targetFor(dir: string, artifact: Artifact, mode: RemovalMode): Target {
  if (artifact.storage !== "saved") {
    throw new AppError(409, "仅可移除已登记且已落盘过的产物");
  }
  const file = verifiedArtifactPath(dir, artifact.path);
  const stat = statEntry(file);
  if (mode === "missing" && stat) {
    throw new AppError(409, "仅可移除已登记且文件缺失的产物：文件仍存在，请先刷新");
  }
  if (mode === "recycle") {
    if (!stat) throw new AppError(409, "文件已缺失，请刷新后确认清理登记");
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1n) {
      throw new AppError(409, "只允许回收本项目内的单一普通文件");
    }
    if (process.platform === "win32" && file.startsWith("\\\\")) {
      throw new AppError(409, "网络目录不支持安全回收，未修改文件");
    }
  }
  return { artifact, file, stat };
}

function cleanedCreative(bytes: Buffer, known: Set<string>, removed: Set<string>): Json {
  const view = decode(bytes);
  try {
    parseView(view, known);
  } catch {
    throw new AppError(409, "创作视图配置无效，请先修复资源引用；未修改文件");
  }
  view.resources = array(view.resources).filter(
    (value) => !removed.has(String(record(value).artifactId)),
  );
  if (view.highlights !== undefined) {
    view.highlights = array(view.highlights).filter((id) => !removed.has(String(id)));
  }
  if (view.relations !== undefined) {
    view.relations = array(view.relations).filter((value) => {
      const edge = record(value);
      return !removed.has(String(edge.from)) && !removed.has(String(edge.to));
    });
  }
  return view;
}

function buildPlan(
  root: string,
  projectId: string,
  ids: readonly string[],
  mode: RemovalMode,
): Plan {
  assertProjectId(projectId);
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !/^a-[a-f0-9-]+$/.test(id))
  ) {
    throw new AppError(400, "产物 ID 不合法或重复");
  }
  const { dir, manifest } = projectDirectory(root, projectId);
  const saved = getDocument(dir, "manifest.json");
  if (!saved.before) throw new AppError(404, "任务不存在");
  const data = decode(saved.before);
  // Preserve unrecognized historical fields; use exactly these bytes for the CAS
  // and ensure the validated project did not change during the read.
  const reloaded = projectDirectory(root, projectId).manifest;
  for (const key of ["artifacts", "events", "updatedAt"] as const) {
    if (JSON.stringify(manifest[key]) !== JSON.stringify(reloaded[key])) {
      throw new AppError(409, "项目登记已变化，请刷新后重试");
    }
  }
  const remove = new Set(ids);
  const existing = array(data.artifacts).filter((value) => remove.has(String(record(value).id)));
  const artifacts = reloaded.artifacts.filter((artifact) => remove.has(artifact.id));
  if (artifacts.length !== ids.length || existing.length !== ids.length) {
    throw new AppError(404, "找不到所请求的产物登记");
  }
  const keep = reloaded.artifacts.filter((artifact) => !remove.has(artifact.id));
  const removedPaths = new Set(artifacts.map(({ path }) => path.toLowerCase()));
  const targets = artifacts.map((artifact) => {
    const raw = record(existing.find((value) => record(value).id === artifact.id));
    if (String(raw.path).replaceAll("\\", "/") !== artifact.path) {
      throw new AppError(409, "产物登记已变化，请刷新后重试");
    }
    const target = targetFor(dir, artifact, mode);
    if (keep.some((item) => item.path.toLowerCase() === artifact.path.toLowerCase())) {
      throw new AppError(409, "多个登记指向同一路径，请先核对登记");
    }
    return target;
  });
  const view = getDocument(dir, "creative-view.json");
  const historicalIds = new Set<string>();
  if (view.before) {
    try {
      const parsed = parseView(
        decode(view.before),
        new Set(reloaded.artifacts.map(({ id }) => id)),
      );
      const groups = new Set(
        parsed.groups.filter((group) => group.referenceMode === "historical").map(({ id }) => id),
      );
      for (const resource of parsed.resources)
        if (groups.has(resource.groupId)) historicalIds.add(resource.artifactId);
    } catch {
      throw new AppError(409, "创作视图配置无效，请先修复资源引用；未修改文件");
    }
  }
  const historical = new Set<string>();
  for (const { artifact } of targets) {
    const refs = referencesTo(
      dir,
      projectId,
      keep,
      artifact,
      removedPaths,
      undefined,
      historicalIds,
    );
    if (refs.blocking.length) {
      throw new AppError(409, "仍被当前资料或配套入口引用，未删除：" + refs.blocking.join("、"));
    }
    for (const path of refs.historical) historical.add(path);
  }
  const historicalReferences = [...historical].sort();
  const versions = getDocument(dir, "version-groups.json");
  const documents = [view, versions, saved];
  const updates: Update[] = [];
  const stage = (doc: Document, next: Json) => {
    if (!doc.before) return;
    const after = encode(next);
    if (after.toString() !== doc.before.toString())
      updates.push({ ...doc, before: doc.before, after });
  };
  if (view.before) {
    stage(
      view,
      cleanedCreative(view.before, new Set(reloaded.artifacts.map(({ id }) => id)), remove),
    );
  }
  if (versions.before) {
    readVersionGroups(dir);
    const grouped = decode(versions.before);
    const assignments = record(grouped.assignments);
    for (const id of ids) delete assignments[id];
    stage(versions, grouped);
  }
  const at = new Date().toISOString();
  data.artifacts = array(data.artifacts).filter((value) => !remove.has(String(record(value).id)));
  data.updatedAt = at;
  data.events = [
    ...array(data.events),
    ...existing.map((artifact) => ({
      at,
      action: mode === "recycle" ? "artifact-recycled" : "artifact-removed-missing",
      artifact,
    })),
  ];
  stage(saved, data);

  const fingerprint = createHash("sha256");
  fingerprint.update(JSON.stringify([projectId, mode, ids, historicalReferences]));
  for (const doc of documents)
    fingerprint.update(JSON.stringify([doc.name, doc.before?.toString("base64") ?? null]));
  for (const { stat } of targets) {
    fingerprint.update(stat ? [stat.dev, stat.ino, stat.size, stat.mtimeNs].join(":") : "missing");
  }
  return {
    root,
    dir,
    projectId,
    mode,
    targets,
    documents,
    updates,
    historicalReferences,
    revision: fingerprint.digest("hex"),
  };
}

function currentIs(doc: Document, desired: Buffer | null): boolean {
  const current = readDocument(doc.file);
  return current === null || desired === null ? current === desired : current.equals(desired);
}

function verifyDocuments(plan: Plan) {
  if (!plan.documents.every((doc) => currentIs(doc, doc.before))) {
    throw new AppError(409, "项目登记已变化，请刷新后重试");
  }
}

function store(file: string, data: Buffer) {
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, data, { flag: "wx", flush: true });
    renameSync(temp, file);
  } finally {
    if (statEntry(temp)) unlinkSync(temp);
  }
}

function ensureDirectory(root: string, relative: string) {
  const dir = safePath(root, relative);
  if (!statEntry(dir)) {
    try {
      mkdirSync(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  const stat = statEntry(dir);
  if (!stat?.isDirectory() || stat.isSymbolicLink()) {
    throw new AppError(409, "本机恢复目录不可用，未删除文件");
  }
  return dir;
}

function withProjectDirectory<T>(
  root: string,
  projectId: string,
  run: (journalDir: string) => T,
): T {
  assertProjectId(projectId);
  ensureDirectory(root, ".local");
  const parent = ensureDirectory(root, ".local/creative-removals");
  const journalDir = safePath(parent, projectId);
  try {
    mkdirSync(journalDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new AppError(409, "该项目已有资源操作正在执行，或有待人工恢复的本机记录");
  }
  return run(journalDir);
}

function start(journalDir: string, plan: Plan) {
  const log = join(journalDir, "recovery.json");
  const backup = join(journalDir, "resource-backup");
  const written: Update[] = [];
  const target = plan.mode === "recycle" ? plan.targets[0] : undefined;
  let backupReady = false;
  let recoveryRequired = false;

  function close() {
    if (recoveryRequired) return;
    try {
      if (statEntry(backup)) unlinkSync(backup);
      if (statEntry(log)) unlinkSync(log);
      rmdirSync(journalDir);
    } catch {
      // Leftovers are safe by default: the per-project recovery directory blocks
      // subsequent mutations until it can be inspected.
    }
  }

  function prepare() {
    verifyDocuments(plan);
    for (const entry of plan.targets) {
      if (!sameFile(entry.stat, statEntry(verifiedArtifactPath(plan.dir, entry.artifact.path)))) {
        throw new AppError(409, "文件已变化，请刷新后重试");
      }
    }
    writeFileSync(
      log,
      encode({
        mode: plan.mode,
        projectId: plan.projectId,
        files: plan.targets.map(({ artifact }) => artifact.path),
        updates: plan.updates.map(({ name, before, after }) => ({
          name,
          before: before.toString("base64"),
          after: after.toString("base64"),
        })),
      }),
      { flag: "wx", flush: true },
    );
    if (target) {
      // A successful hard link costs no second copy for large media. If the
      // volume cannot preserve the exact file, refuse to invoke the Shell.
      linkSync(target.file, backup);
      backupReady = true;
      if (
        !sameFile(target.stat, statEntry(backup)) ||
        !sameFile(target.stat, statEntry(target.file))
      ) {
        throw new AppError(409, "文件已变化，请刷新后重试");
      }
    }
  }

  function sync() {
    verifyDocuments(plan);
    if (
      plan.targets.some(({ artifact }) => statEntry(verifiedArtifactPath(plan.dir, artifact.path)))
    ) {
      throw new AppError(409, "文件仍存在或已恢复，未移除登记");
    }
    for (const update of plan.updates) {
      if (!currentIs(update, update.before)) {
        throw new AppError(409, "项目登记已变化，请刷新后重试");
      }
      store(update.file, update.after);
      written.push(update);
    }
  }

  function rollback(error: unknown): never {
    for (const item of written.reverse()) {
      try {
        if (!currentIs(item, item.after)) throw new Error("Concurrent metadata update");
        store(item.file, item.before);
      } catch {
        recoveryRequired = true;
      }
    }
    if (target && backupReady) {
      try {
        const path = verifiedArtifactPath(plan.dir, target.artifact.path);
        const current = statEntry(path);
        if (!current) {
          const stat = statEntry(backup);
          if (!stat?.isFile() || !sameFile(stat, target.stat))
            throw new Error("Invalid recovery copy");
          // The Shell may already have moved one link to the Recycle Bin.
          // Restore independent bytes, so the next operation does not see a
          // shared Windows Recycle Bin link at this path.
          copyFileSync(backup, path, constants.COPYFILE_EXCL);
          const restored = statEntry(path);
          if (!restored?.isFile() || restored.size !== stat.size)
            throw new Error("Incomplete recovery copy");
          utimesSync(path, Number(stat.atimeMs) / 1000, Number(stat.mtimeMs) / 1000);
        } else if (!sameFile(current, statEntry(backup))) throw new Error("Replaced target");
      } catch {
        recoveryRequired = true;
      }
    }
    if (recoveryRequired) {
      throw new AppError(409, "同步中断，已保留本机恢复记录。请勿继续修改此项目的文件");
    }
    if (error instanceof AppError) throw error;
    throw new AppError(409, "本机文件或登记不可安全更新，已停止本次操作");
  }
  return { prepare, sync, rollback, close };
}

export function previewArtifactRemoval(
  root: string,
  projectId: string,
  id: string,
  mode: RemovalMode,
): Promise<RemovalPreview> {
  return withWriteLock(() => {
    if (mode === "recycle" && process.platform !== "win32") {
      throw new AppError(501, "当前系统不支持工作台回收文件，未永久删除");
    }
    const plan = buildPlan(root, projectId, [id], mode);
    const { artifact } = plan.targets[0]!;
    return {
      id,
      path: artifact.path,
      title: artifact.title,
      selected: artifact.status === "selected",
      historicalReferences: plan.historicalReferences,
      mode,
      revision: plan.revision,
    };
  });
}

export function applyArtifactRemoval(
  root: string,
  projectId: string,
  id: string,
  mode: RemovalMode,
  revision: string,
  recycle: RecycleFile = recycleInExplorer,
): Promise<{ id: string; mode: RemovalMode }> {
  return withWriteLock(() =>
    withProjectDirectory(root, projectId, async (journalDir) => {
      let transaction: ReturnType<typeof start> | undefined;
      try {
        const plan = buildPlan(root, projectId, [id], mode);
        if (plan.revision !== revision) throw new AppError(409, "登记或文件已变化，请重新确认操作");
        transaction = start(journalDir, plan);
        transaction.prepare();
        if (mode === "recycle") await recycle(plan.targets[0]!.file);
        transaction.sync();
        return { id, mode };
      } catch (error) {
        if (transaction) transaction.rollback(error);
        throw error;
      } finally {
        if (transaction) transaction.close();
        else rmdirSync(journalDir);
      }
    }),
  );
}

export function removeMissingArtifacts(
  root: string,
  projectId: string,
  ids: readonly string[],
): number {
  return withProjectDirectory(root, projectId, (journalDir) => {
    let transaction: ReturnType<typeof start> | undefined;
    try {
      const plan = buildPlan(root, projectId, ids, "missing");
      transaction = start(journalDir, plan);
      transaction.prepare();
      transaction.sync();
      return plan.targets.length;
    } catch (error) {
      if (transaction) transaction.rollback(error);
      throw error;
    } finally {
      if (transaction) transaction.close();
      else rmdirSync(journalDir);
    }
  });
}
