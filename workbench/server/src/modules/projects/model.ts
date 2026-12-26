import type { CreativeViewState } from "../../../../shared/creative-project.ts";
import type { Artifact } from "../../lib/manifest.ts";
import type { ArtifactStatus } from "../../lib/paths.ts";
import type { SnapshotSummary } from "../../lib/workflow.ts";

export type ArtifactKind = "image" | "svg" | "json" | "html" | "video" | "file";

export interface ArtifactView extends Artifact {
  versionKey: string;
  versionConflict: boolean;
  kind: ArtifactKind;
  fileState?: "missing" | "unavailable";
  fileUrl: string | null;
  previewUrl: string | null;
}

export interface VersionView {
  key: string;
  label: string;
  count: number;
  updatedAt: string;
  conflict: boolean;
  artifactIds: string[];
}

export interface CoverView {
  path: string;
  title: string;
  url: string;
}

export interface ProjectSummary {
  id: string;
  title: string;
  status: ArtifactStatus;
  createdAt: string;
  updatedAt: string;
  artifactCount: number;
  savedCount: number;
  pendingCount: number;
  versionCount: number;
  snapshotCount: number;
  cover: CoverView | null;
  versions: VersionView[];
  searchText: string;
}

export interface ProjectDetail {
  id: string;
  title: string;
  status: ArtifactStatus;
  createdAt: string;
  updatedAt: string;
  brief: { content: string; sha256: string; bytes: number };
  artifacts: ArtifactView[];
  versions: VersionView[];
  snapshots: SnapshotSummary[];
  creativeView: CreativeViewState;
}
