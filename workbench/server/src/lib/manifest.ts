import { createHash } from "node:crypto";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { AppError } from "../error.ts";
import {
  type ArtifactStatus,
  artifactPath,
  assertProjectId,
  isArtifactStatus,
  isStorage,
  type Storage,
  safePath,
  toSlash,
} from "./paths.ts";

export interface Artifact {
  id: string;
  path: string;
  title: string;
  note: string;
  status: ArtifactStatus;
  storage: Storage;
  updatedAt: string;
  sha256?: string;
  bytes?: number;
}

export interface ProjectEvent {
  at: string;
  action: string;
  [key: string]: unknown;
}

export interface Manifest {
  schemaVersion: 1;
  id: string;
  title: string;
  status: ArtifactStatus;
  createdAt: string;
  updatedAt: string;
  artifacts: Artifact[];
  events: ProjectEvent[];
}

export interface Brief {
  content: string;
  sha256: string;
  bytes: number;
}

export interface LoadedProject {
  dir: string;
  manifest: Manifest;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function parseArtifact(dir: string, raw: unknown): Artifact {
  if (!isRecord(raw)) {
    throw new AppError(500, "无效清单：产物条目必须是对象");
  }
  const { id, path, title, note, status, storage, updatedAt, sha256, bytes } = raw;
  if (typeof id !== "string" || !/^a-[a-f0-9-]+$/.test(id)) {
    throw new AppError(500, "无效清单：产物 ID 不合法");
  }
  if (typeof path !== "string" || !path) {
    throw new AppError(500, "无效清单：产物路径缺失");
  }
  if (typeof title !== "string" || !isArtifactStatus(status) || !isStorage(storage)) {
    throw new AppError(500, "无效清单：产物字段不合法");
  }
  if (!validDate(updatedAt)) {
    throw new AppError(500, "无效清单：产物更新时间不合法");
  }
  if (note !== undefined && typeof note !== "string") {
    throw new AppError(500, "无效清单：产物说明不合法");
  }
  if (sha256 !== undefined && (typeof sha256 !== "string" || !/^[a-f0-9]{64}$/.test(sha256))) {
    throw new AppError(500, "无效清单：产物指纹不合法");
  }
  if (bytes !== undefined && (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes < 0)) {
    throw new AppError(500, "无效清单：产物大小不合法");
  }
  artifactPath(dir, toSlash(path));
  return {
    id,
    path: toSlash(path),
    title,
    note: note ?? "",
    status,
    storage,
    updatedAt,
    sha256,
    bytes,
  };
}

export function loadProject(root: string, id: string): LoadedProject {
  assertProjectId(id);
  const dir = safePath(root, "projects/" + id);
  if (!existsSync(dir)) {
    throw new AppError(404, "任务不存在");
  }
  const manifestFile = safePath(dir, "manifest.json");
  if (!existsSync(manifestFile)) {
    throw new AppError(404, "任务不存在");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(manifestFile, "utf8"));
  } catch {
    throw new AppError(500, `${id}: 清单无法解析`);
  }
  if (
    !isRecord(raw) ||
    raw.schemaVersion !== 1 ||
    raw.id !== id ||
    typeof raw.title !== "string" ||
    !isArtifactStatus(raw.status) ||
    !validDate(raw.createdAt) ||
    !validDate(raw.updatedAt) ||
    !Array.isArray(raw.artifacts) ||
    !Array.isArray(raw.events)
  ) {
    throw new AppError(500, `${id}: 无效清单`);
  }
  const artifacts: Artifact[] = [];
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const entry of raw.artifacts) {
    const artifact = parseArtifact(dir, entry);
    if (ids.has(artifact.id) || paths.has(artifact.path)) {
      throw new AppError(500, `${id}: 无效或重复产物`);
    }
    ids.add(artifact.id);
    paths.add(artifact.path);
    artifacts.push(artifact);
  }
  return {
    dir,
    manifest: {
      schemaVersion: 1,
      id,
      title: raw.title,
      status: raw.status,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt,
      artifacts,
      events: raw.events.filter(isRecord) as ProjectEvent[],
    },
  };
}

export function listProjects(root: string): LoadedProject[] {
  const projectsDir = safePath(root, "projects");
  if (!existsSync(projectsDir)) {
    return [];
  }
  const entries = readdirSync(projectsDir, { withFileTypes: true }).filter(
    (entry) => entry.name !== ".gitkeep",
  );
  const projects = entries.map((entry) => {
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      throw new AppError(500, `projects 内只能包含任务目录: ${entry.name}`);
    }
    return loadProject(root, entry.name);
  });
  return projects.sort((a, b) => b.manifest.updatedAt.localeCompare(a.manifest.updatedAt));
}

export function readBrief(projectDir: string): Brief {
  const file = safePath(projectDir, "brief.md");
  if (!existsSync(file)) {
    const content = "";
    return { content, sha256: hash(content), bytes: 0 };
  }
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new AppError(500, "任务说明必须是普通文件");
  }
  const content = readFileSync(file, "utf8");
  return { content, sha256: hash(content), bytes: stat.size };
}

export function hash(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export function fingerprint(file: string): { sha256: string; bytes: number } {
  if (!existsSync(file)) {
    throw new AppError(404, "文件不存在");
  }
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new AppError(400, "产物必须是普通文件");
  }
  return { sha256: hash(readFileSync(file)), bytes: stat.size };
}
