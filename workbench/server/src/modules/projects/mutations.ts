import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  realpathSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, relative, sep } from "node:path";
import { AppError } from "../../error.ts";
import { loadProject, type Manifest } from "../../lib/manifest.ts";
import {
  type ArtifactStatus,
  assertProjectId,
  isArtifactStatus,
  safePath,
} from "../../lib/paths.ts";

const now = () => new Date().toISOString();

// All workbench metadata writes are local and infrequent; one queue keeps a
// status change from racing a batch deletion without risking lock-order bugs.
let queue: Promise<unknown> = Promise.resolve();
export function withWriteLock<T>(task: () => T | Promise<T>): Promise<T> {
  const run = queue.catch(() => undefined).then(task);
  queue = run.catch(() => undefined);
  return run;
}

function persist(dir: string, manifest: Manifest): void {
  manifest.updatedAt = now();
  const file = safePath(dir, "manifest.json");
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    renameSync(temp, file);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

export function projectDirectory(root: string, id: string): { dir: string; manifest: Manifest } {
  const loaded = loadProject(root, id);
  const stat = lstatSync(loaded.dir);
  if (stat.isSymbolicLink() || !stat.isDirectory()) {
    throw new AppError(400, `项目目录不合法：${id}`);
  }
  const projectsRoot = realpathSync(safePath(root, "projects"));
  const rel = relative(projectsRoot, realpathSync(loaded.dir));
  if (!rel || rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) {
    throw new AppError(400, `项目目录超出工作区：${id}`);
  }
  return loaded;
}

export interface StatusChange {
  id: string;
  from: ArtifactStatus;
  to: ArtifactStatus;
}

export function changeProjectStatus(
  root: string,
  id: string,
  status: string,
): Promise<StatusChange> {
  if (!isArtifactStatus(status)) throw new AppError(400, "无效状态");
  assertProjectId(id);
  return withWriteLock(() => {
    const { dir, manifest } = loadProject(root, id);
    const from = manifest.status;
    if (from !== status) {
      manifest.events.push({
        at: now(),
        action: "project-status-changed",
        target: "project",
        from,
        to: status,
      });
      manifest.status = status;
      persist(dir, manifest);
    }
    return { id, from, to: status };
  });
}

export interface DeletedProject {
  id: string;
  title: string;
}

export function deleteArchivedProjects(
  root: string,
  ids: readonly string[],
): Promise<{ deleted: DeletedProject[] }> {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError(400, "请提供要删除的项目");
  }
  if (ids.some((id) => typeof id !== "string")) {
    throw new AppError(400, "项目 ID 必须是文本");
  }
  if (new Set(ids).size !== ids.length) {
    throw new AppError(400, "项目 ID 不能重复");
  }
  return withWriteLock(() => {
    // Validate every target before touching any file, so a bad id or a project
    // that is no longer archived cannot leave a half-finished deletion.
    const targets = ids.map((id) => {
      const { dir, manifest } = projectDirectory(root, id);
      if (manifest.status !== "archived") {
        throw new AppError(409, `仅可删除已归档项目：${id}`);
      }
      return { id, dir, title: manifest.title };
    });
    for (const target of targets) {
      rmSync(target.dir, { recursive: true, force: false });
    }
    // The removed manifest cannot hold this audit record, so keep a local,
    // structured trace on the workbench server instead.
    console.info(
      JSON.stringify({
        action: "archived-projects-deleted",
        at: now(),
        projects: targets.map(({ id, title }) => ({ id, title })),
      }),
    );
    return { deleted: targets.map(({ id, title }) => ({ id, title })) };
  });
}
