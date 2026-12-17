import { type Artifact, listProjects, loadProject, readBrief } from "../../lib/manifest.ts";
import { isHtml, isJson, isMp4, isPreviewImage, isSvg } from "../../lib/mime.ts";
import {
  artifactVersion,
  groupByVersion,
  readVersionGroups,
  type VersionGroup,
  type VersionGroups,
} from "../../lib/versioning.ts";
import { readWorkflow, snapshotSummary, snapshotsByRecent } from "../../lib/workflow.ts";
import type {
  ArtifactKind,
  ArtifactView,
  CoverView,
  ProjectDetail,
  ProjectSummary,
  VersionView,
} from "./model.ts";

export function fileUrl(projectId: string, relativePath: string): string {
  const path = relativePath
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `/files/projects/${encodeURIComponent(projectId)}/${path}`;
}

function kindOf(path: string): ArtifactKind {
  if (isPreviewImage(path)) return "image";
  if (isSvg(path)) return "svg";
  if (isJson(path)) return "json";
  if (isHtml(path)) return "html";
  if (isMp4(path)) return "video";
  return "file";
}

export function artifactView(
  projectId: string,
  artifact: Artifact,
  groups?: VersionGroups,
): ArtifactView {
  const { key, conflict } = artifactVersion(artifact, groups);
  const saved = artifact.storage === "saved";
  const url = saved ? fileUrl(projectId, artifact.path) : null;
  const kind = kindOf(artifact.path);
  return {
    ...artifact,
    versionKey: key,
    versionConflict: conflict,
    kind,
    fileUrl: url,
    previewUrl: kind === "image" || kind === "svg" ? url : null,
  };
}

function versionView(group: VersionGroup): VersionView {
  return {
    key: group.key,
    label: group.label,
    count: group.artifacts.length,
    updatedAt: group.updatedAt,
    conflict: group.conflict,
    artifactIds: group.artifactIds,
  };
}

function coverOf(projectId: string, artifacts: Artifact[]): CoverView | null {
  const candidates = artifacts
    .filter(
      (artifact) =>
        artifact.storage === "saved" && (isPreviewImage(artifact.path) || isSvg(artifact.path)),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const cover = candidates[0];
  if (!cover) return null;
  return { path: cover.path, title: cover.title, url: fileUrl(projectId, cover.path) };
}

export function listProjectSummaries(root: string): ProjectSummary[] {
  return listProjects(root).map(({ dir, manifest }) => {
    const workflow = readWorkflow(dir, manifest.id);
    const groups = readVersionGroups(dir);
    const artifacts = manifest.artifacts.map((artifact) =>
      artifactView(manifest.id, artifact, groups),
    );
    const versions = groupByVersion(manifest.artifacts, groups).map(versionView);
    const searchText = [
      manifest.title,
      manifest.id,
      ...manifest.artifacts.map(
        (artifact) => `${artifact.title} ${artifact.path} ${artifact.note}`,
      ),
    ]
      .join(" ")
      .toLowerCase();
    return {
      id: manifest.id,
      title: manifest.title,
      status: manifest.status,
      createdAt: manifest.createdAt,
      updatedAt: manifest.updatedAt,
      artifactCount: artifacts.length,
      savedCount: artifacts.filter((artifact) => artifact.storage === "saved").length,
      pendingCount: artifacts.filter((artifact) => artifact.storage === "pending").length,
      versionCount: versions.length,
      snapshotCount: workflow.snapshots.length,
      cover: coverOf(manifest.id, manifest.artifacts),
      versions,
      searchText,
    };
  });
}

export function getProjectDetail(root: string, id: string): ProjectDetail {
  const { dir, manifest } = loadProject(root, id);
  const workflow = readWorkflow(dir, manifest.id);
  const brief = readBrief(dir);
  const groups = readVersionGroups(dir);
  return {
    id: manifest.id,
    title: manifest.title,
    status: manifest.status,
    createdAt: manifest.createdAt,
    updatedAt: manifest.updatedAt,
    brief,
    artifacts: manifest.artifacts.map((artifact) => artifactView(manifest.id, artifact, groups)),
    versions: groupByVersion(manifest.artifacts, groups).map(versionView),
    snapshots: snapshotsByRecent(workflow.snapshots).map(snapshotSummary),
  };
}
