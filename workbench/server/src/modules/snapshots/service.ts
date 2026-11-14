import { readFileSync, statSync } from "node:fs";
import { AppError } from "../../error.ts";
import { type Artifact, hash, loadProject, readBrief } from "../../lib/manifest.ts";
import { artifactPath } from "../../lib/paths.ts";
import {
  findSnapshot,
  type RecordSnapshotInput,
  readWorkflow,
  recordSnapshot,
  type Snapshot,
} from "../../lib/workflow.ts";
import { artifactView } from "../projects/service.ts";
import type { DriftState, SnapshotDetail } from "./model.ts";

function fingerprintCurrent(file: string): { sha256: string } {
  statSync(file);
  return { sha256: hash(readFileSync(file)) };
}

function driftOf(
  projectDir: string,
  artifact: Artifact,
  current: Map<string, Artifact>,
): DriftState {
  if (artifact.storage === "pending") return "pending";
  const live = current.get(artifact.path);
  if (!live || live.storage !== "saved") return "missing";
  const file = artifactPath(projectDir, artifact.path);
  try {
    if (fingerprintCurrent(file).sha256 !== artifact.sha256) return "changed";
    return "ok";
  } catch {
    return "missing";
  }
}

function toDetail(
  projectId: string,
  projectDir: string,
  snapshot: Snapshot,
  current: Map<string, Artifact>,
): SnapshotDetail {
  let missing = 0;
  let changed = 0;
  const artifacts = snapshot.artifacts.map((item) => {
    const drift = driftOf(projectDir, item, current);
    if (drift === "missing") missing += 1;
    if (drift === "changed") changed += 1;
    return { ...artifactView(projectId, item), drift };
  });
  return {
    id: snapshot.id,
    title: snapshot.title,
    note: snapshot.note,
    createdAt: snapshot.createdAt,
    project: snapshot.project,
    brief: snapshot.brief,
    artifacts,
    drift: { missing, changed, total: snapshot.artifacts.length },
  };
}

export function getSnapshotDetail(
  root: string,
  projectId: string,
  snapshotId: string,
): SnapshotDetail {
  const { dir, manifest } = loadProject(root, projectId);
  const workflow = readWorkflow(dir, projectId);
  const snapshot = findSnapshot(workflow, snapshotId);
  if (!snapshot) {
    throw new AppError(404, "快照不存在");
  }
  const current = new Map(manifest.artifacts.map((artifact) => [artifact.path, artifact]));
  return toDetail(projectId, dir, snapshot, current);
}

export async function createSnapshot(
  root: string,
  projectId: string,
  input: RecordSnapshotInput,
): Promise<SnapshotDetail> {
  const { dir, manifest } = loadProject(root, projectId);
  const brief = readBrief(dir);
  const snapshot = await recordSnapshot(dir, manifest, brief, input);
  const current = new Map(manifest.artifacts.map((artifact) => [artifact.path, artifact]));
  return toDetail(projectId, dir, snapshot, current);
}
