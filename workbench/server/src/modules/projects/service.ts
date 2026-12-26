import { type Artifact, listProjects, loadProject, readBrief } from "../../lib/manifest.ts";
import { isHtml, isJson, isMp4, isPreviewImage, isSvg } from "../../lib/mime.ts";
import { artifactPath } from "../../lib/paths.ts";
import {
  artifactVersion,
  groupByVersion,
  readVersionGroups,
  type VersionGroup,
  type VersionGroups,
} from "../../lib/versioning.ts";
import { readWorkflow, snapshotSummary, snapshotsByRecent } from "../../lib/workflow.ts";
import { readCreativeView } from "./creative-view.ts";
import type {
  ArtifactKind,
  ArtifactView,
  CoverView,
  ProjectDetail,
  ProjectSummary,
  VersionView,
} from "./model.ts";
import { statEntry } from "./removal-references.ts";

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
  projectDir?: string,
): ArtifactView {
  const { key, conflict } = artifactVersion(artifact, groups);
  const saved = artifact.storage === "saved";
  let fileState: ArtifactView["fileState"];
  if (saved && projectDir) {
    try {
      const stat = statEntry(artifactPath(projectDir, artifact.path));
      if (!stat) fileState = "missing";
      else if (!stat.isFile() || stat.isSymbolicLink()) fileState = "unavailable";
    } catch {
      fileState = "unavailable";
    }
  }
  const url = saved && !fileState ? fileUrl(projectId, artifact.path) : null;
  const kind = kindOf(artifact.path);
  return {
    ...artifact,
    ...(fileState ? { fileState } : {}),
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

function coverOf(artifacts: ArtifactView[]): CoverView | null {
  const candidates = artifacts
    .filter((artifact) => artifact.previewUrl)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const cover = candidates[0];
  if (!cover?.previewUrl) return null;
  return { path: cover.path, title: cover.title, url: cover.previewUrl };
}

export function listProjectSummaries(root: string): ProjectSummary[] {
  return listProjects(root).map(({ dir, manifest }) => {
    const workflow = readWorkflow(dir, manifest.id);
    const groups = readVersionGroups(dir);
    const artifacts = manifest.artifacts.map((artifact) =>
      artifactView(manifest.id, artifact, groups, dir),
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
      cover: coverOf(artifacts),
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
    artifacts: manifest.artifacts.map((artifact) =>
      artifactView(manifest.id, artifact, groups, dir),
    ),
    versions: groupByVersion(manifest.artifacts, groups).map(versionView),
    snapshots: snapshotsByRecent(workflow.snapshots).map(snapshotSummary),
    creativeView: readCreativeView(dir, new Set(manifest.artifacts.map((artifact) => artifact.id))),
  };
}
