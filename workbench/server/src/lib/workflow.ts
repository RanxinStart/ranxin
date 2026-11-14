import { randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { AppError } from "../error.ts";
import type { Artifact, Manifest } from "./manifest.ts";
import { type Brief, fingerprint, hash } from "./manifest.ts";
import {
  type ArtifactStatus,
  artifactPath,
  isArtifactStatus,
  isStorage,
  type Storage,
  safePath,
} from "./paths.ts";

export interface SnapshotArtifact {
  id: string;
  path: string;
  title: string;
  note: string;
  status: ArtifactStatus;
  storage: Storage;
  sha256?: string;
  bytes?: number;
  updatedAt: string;
}

export interface Snapshot {
  id: string;
  title: string;
  note: string;
  createdAt: string;
  project: { title: string; status: ArtifactStatus };
  brief: Brief;
  artifacts: SnapshotArtifact[];
}

export interface WorkflowFile {
  schemaVersion: 1;
  projectId: string;
  snapshots: Snapshot[];
}

export interface SnapshotSummary {
  id: string;
  title: string;
  note: string;
  createdAt: string;
  artifactCount: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function emptyWorkflow(projectId: string): WorkflowFile {
  return { schemaVersion: 1, projectId, snapshots: [] };
}

function invalid(projectId: string, reason: string): never {
  throw new AppError(500, `${projectId}/workflow.json: 无效快照文件（${reason}）`);
}

function validateSnapshot(projectDir: string, projectId: string, raw: unknown): Snapshot {
  if (!isRecord(raw)) invalid(projectId, "快照必须是对象");
  const { id, title, note, createdAt, project, brief, artifacts } = raw;
  if (typeof id !== "string" || !/^s-[a-f0-9-]+$/.test(id)) invalid(projectId, "快照 ID 不合法");
  if (typeof title !== "string" || typeof note !== "string" || !validDate(createdAt)) {
    invalid(projectId, "快照标题、说明或时间不合法");
  }
  if (
    !isRecord(project) ||
    typeof project.title !== "string" ||
    !isArtifactStatus(project.status)
  ) {
    invalid(projectId, "快照任务信息不合法");
  }
  if (!isRecord(brief) || typeof brief.content !== "string") {
    invalid(projectId, "快照任务说明不合法");
  }
  if (typeof brief.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(brief.sha256)) {
    invalid(projectId, "快照任务说明指纹不合法");
  }
  if (
    typeof brief.bytes !== "number" ||
    !Number.isInteger(brief.bytes) ||
    brief.bytes !== Buffer.byteLength(brief.content) ||
    hash(brief.content) !== brief.sha256
  ) {
    invalid(projectId, "快照任务说明指纹不一致");
  }
  if (!Array.isArray(artifacts)) invalid(projectId, "快照资源必须是数组");

  const ids = new Set<string>();
  const paths = new Set<string>();
  const snapshotArtifacts: SnapshotArtifact[] = [];
  for (const entry of artifacts) {
    if (!isRecord(entry)) invalid(projectId, "快照资源条目必须是对象");
    if (
      typeof entry.id !== "string" ||
      !/^a-[a-f0-9-]+$/.test(entry.id) ||
      typeof entry.path !== "string" ||
      typeof entry.title !== "string"
    ) {
      invalid(projectId, "快照资源字段不合法");
    }
    if (
      !isArtifactStatus(entry.status) ||
      !isStorage(entry.storage) ||
      typeof entry.updatedAt !== "string" ||
      !validDate(entry.updatedAt)
    ) {
      invalid(projectId, "快照资源状态不合法");
    }
    if (entry.note !== undefined && typeof entry.note !== "string") {
      invalid(projectId, "快照资源说明不合法");
    }
    if (
      entry.sha256 !== undefined &&
      (typeof entry.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(entry.sha256))
    ) {
      invalid(projectId, "快照资源指纹不合法");
    }
    if (
      entry.bytes !== undefined &&
      (typeof entry.bytes !== "number" || !Number.isInteger(entry.bytes) || entry.bytes < 0)
    ) {
      invalid(projectId, "快照资源大小不合法");
    }
    if (
      entry.storage === "saved" &&
      (typeof entry.sha256 !== "string" || typeof entry.bytes !== "number")
    ) {
      invalid(projectId, "已保存资源缺少指纹或大小");
    }
    artifactPath(projectDir, entry.path);
    if (ids.has(entry.id) || paths.has(entry.path)) invalid(projectId, "快照资源重复");
    ids.add(entry.id);
    paths.add(entry.path);
    snapshotArtifacts.push({
      id: entry.id,
      path: entry.path,
      title: entry.title,
      note: entry.note ?? "",
      status: entry.status,
      storage: entry.storage,
      sha256: entry.sha256,
      bytes: entry.bytes,
      updatedAt: entry.updatedAt,
    });
  }
  return {
    id,
    title,
    note,
    createdAt,
    project: { title: project.title, status: project.status },
    brief: { content: brief.content, sha256: brief.sha256, bytes: brief.bytes },
    artifacts: snapshotArtifacts,
  };
}

export function readWorkflow(projectDir: string, projectId: string): WorkflowFile {
  const file = safePath(projectDir, "workflow.json");
  if (!existsSync(file)) {
    return emptyWorkflow(projectId);
  }
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    invalid(projectId, "workflow.json 必须是普通文件");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    invalid(projectId, "无法解析 JSON");
  }
  if (!isRecord(raw) || raw.schemaVersion !== 1 || raw.projectId !== projectId) {
    invalid(projectId, "schemaVersion 或 projectId 不匹配");
  }
  if (!Array.isArray(raw.snapshots)) invalid(projectId, "snapshots 必须是数组");
  const snapshots: Snapshot[] = [];
  const ids = new Set<string>();
  for (const entry of raw.snapshots) {
    const snapshot = validateSnapshot(projectDir, projectId, entry);
    if (ids.has(snapshot.id)) invalid(projectId, "快照 ID 重复");
    ids.add(snapshot.id);
    snapshots.push(snapshot);
  }
  return { schemaVersion: 1, projectId, snapshots };
}

function writeWorkflow(projectDir: string, workflow: WorkflowFile): void {
  const file = safePath(projectDir, "workflow.json");
  const temp = file + "." + randomUUID() + ".tmp";
  try {
    writeFileSync(temp, JSON.stringify(workflow, null, 2) + "\n", { flag: "wx" });
    renameSync(temp, file);
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

export function snapshotSummary(snapshot: Snapshot): SnapshotSummary {
  return {
    id: snapshot.id,
    title: snapshot.title,
    note: snapshot.note,
    createdAt: snapshot.createdAt,
    artifactCount: snapshot.artifacts.length,
  };
}

export function snapshotsByRecent(snapshots: Snapshot[]): Snapshot[] {
  return [...snapshots].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function snapshotArtifact(artifact: Artifact): SnapshotArtifact {
  return {
    id: artifact.id,
    path: artifact.path,
    title: artifact.title,
    note: artifact.note,
    status: artifact.status,
    storage: artifact.storage,
    sha256: artifact.sha256,
    bytes: artifact.bytes,
    updatedAt: artifact.updatedAt,
  };
}

function defaultTitle(date: Date): string {
  const formatted = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(/\//g, "-");
  return `快照 ${formatted}`;
}

function cleanText(value: unknown, field: string, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") {
    throw new AppError(400, `${field}必须是文本`);
  }
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new AppError(400, `${field}不能超过 ${max} 个字符`);
  }
  return trimmed;
}

const queues = new Map<string, Promise<unknown>>();

function withProjectLock<T>(key: string, task: () => Promise<T> | T): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(task);
  const tail = run.catch(() => undefined);
  queues.set(key, tail);
  void tail.finally(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return run;
}

export interface RecordSnapshotInput {
  title?: unknown;
  note?: unknown;
}

export async function recordSnapshot(
  projectDir: string,
  manifest: Manifest,
  brief: Brief,
  input: RecordSnapshotInput,
): Promise<Snapshot> {
  const title = cleanText(input.title, "标题", 120);
  const note = cleanText(input.note, "备注", 500);
  return withProjectLock(projectDir, () => {
    const issues: string[] = [];
    for (const artifact of manifest.artifacts) {
      if (artifact.storage !== "saved") continue;
      const file = artifactPath(projectDir, artifact.path);
      if (!existsSync(file)) {
        issues.push(`${artifact.path}: 文件缺失`);
        continue;
      }
      const current = fingerprint(file);
      if (current.sha256 !== artifact.sha256) {
        issues.push(`${artifact.path}: 内容与登记指纹不一致`);
      }
    }
    if (issues.length > 0) {
      throw new AppError(409, "当前资源与清单不一致，未记录快照", { issues });
    }
    const workflow = readWorkflow(projectDir, manifest.id);
    const createdAt = new Date();
    const snapshot: Snapshot = {
      id: "s-" + randomUUID(),
      title: title || defaultTitle(createdAt),
      note,
      createdAt: createdAt.toISOString(),
      project: { title: manifest.title, status: manifest.status },
      brief: { content: brief.content, sha256: brief.sha256, bytes: brief.bytes },
      artifacts: manifest.artifacts.map(snapshotArtifact),
    };
    workflow.snapshots.push(snapshot);
    writeWorkflow(projectDir, workflow);
    return snapshot;
  });
}

export function findSnapshot(workflow: WorkflowFile, snapshotId: string): Snapshot | null {
  return workflow.snapshots.find((snapshot) => snapshot.id === snapshotId) ?? null;
}
