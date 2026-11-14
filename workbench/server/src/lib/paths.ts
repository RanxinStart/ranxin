import { existsSync, lstatSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { AppError } from "../error.ts";

export const STATES = ["draft", "selected", "archived", "discarded"] as const;
export type ArtifactStatus = (typeof STATES)[number];

export const STATE_LABELS: Record<ArtifactStatus, string> = {
  draft: "草稿",
  selected: "已选用",
  archived: "已归档",
  discarded: "废稿",
};

export const STORAGES = ["pending", "saved"] as const;
export type Storage = (typeof STORAGES)[number];

export const FOLDERS = ["images", "html", "attachments"] as const;

export function isArtifactStatus(value: unknown): value is ArtifactStatus {
  return typeof value === "string" && (STATES as readonly string[]).includes(value);
}

export function isStorage(value: unknown): value is Storage {
  return typeof value === "string" && (STORAGES as readonly string[]).includes(value);
}

export function toSlash(value: string): string {
  return value.replace(/\\/g, "/");
}

function inside(base: string, target: string): boolean {
  const rel = relative(base, target);
  return rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
}

export function assertProjectId(id: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id || "")) {
    throw new AppError(400, "任务 ID 使用小写英文、数字和短横线");
  }
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(id)) {
    throw new AppError(400, "任务 ID 不能使用系统保留名");
  }
  return id;
}

export function safePath(base: string, relativePath: string): string {
  if (
    !relativePath ||
    isAbsolute(relativePath) ||
    /^[a-z]:/i.test(relativePath) ||
    relativePath.includes("\0") ||
    relativePath.includes(":")
  ) {
    throw new AppError(400, "需要工作区内的相对路径");
  }
  const target = resolve(base, relativePath);
  if (!inside(base, target)) {
    throw new AppError(400, "路径超出工作区");
  }
  let cursor = target;
  while (!existsSync(cursor)) {
    cursor = dirname(cursor);
  }
  if (!inside(realpathSync(base), realpathSync(cursor))) {
    throw new AppError(400, "符号链接超出工作区");
  }
  for (let current = target; current !== base; current = dirname(current)) {
    if (existsSync(current) && lstatSync(current).isSymbolicLink()) {
      throw new AppError(400, "工作区不接受符号链接或目录联接");
    }
  }
  return target;
}

export function artifactPath(projectDir: string, relativePath: string): string {
  const normalized = toSlash(relativePath || "");
  const segments = normalized.split("/");
  if (
    !FOLDERS.some((folder) => normalized.startsWith(folder + "/")) ||
    segments.some((segment) => segment === ".." || segment === "." || !segment)
  ) {
    throw new AppError(400, "产物必须放在 images/、html/ 或 attachments/ 内");
  }
  if (segments.some((segment) => /^\.env(?:\.|$)/i.test(segment))) {
    throw new AppError(400, "工作台不收录环境凭证");
  }
  return safePath(projectDir, normalized);
}
