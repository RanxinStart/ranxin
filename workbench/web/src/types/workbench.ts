import type { CreativeViewState } from "@shared/creative-project";

export type ArtifactStatus = "draft" | "selected" | "archived" | "discarded";
export type Storage = "pending" | "saved";
export type ArtifactKind = "image" | "svg" | "json" | "html" | "video" | "file";
export type DriftState = "ok" | "missing" | "changed" | "pending";

export interface ArtifactView {
  id: string;
  path: string;
  title: string;
  note: string;
  status: ArtifactStatus;
  storage: Storage;
  updatedAt: string;
  sha256?: string;
  bytes?: number;
  versionKey: string;
  versionConflict: boolean;
  kind: ArtifactKind;
  fileState?: "missing" | "unavailable";
  fileUrl: string | null;
  previewUrl: string | null;
}

export interface SnapshotArtifactView extends ArtifactView {
  drift: DriftState;
}

export interface VersionView {
  key: string;
  label: string;
  count: number;
  updatedAt: string;
  conflict: boolean;
  artifactIds: string[];
}

export interface SnapshotSummary {
  id: string;
  title: string;
  note: string;
  createdAt: string;
  artifactCount: number;
}

export interface CoverView {
  path: string;
  title: string;
  url: string;
}

export interface Brief {
  content: string;
  sha256: string;
  bytes: number;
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
  brief: Brief;
  creativeView?: CreativeViewState;
  artifacts: ArtifactView[];
  versions: VersionView[];
  snapshots: SnapshotSummary[];
}

export interface SnapshotDetail {
  id: string;
  title: string;
  note: string;
  createdAt: string;
  project: { title: string; status: ArtifactStatus };
  brief: Brief;
  artifacts: SnapshotArtifactView[];
  drift: { missing: number; changed: number; total: number };
}
