import type { ArtifactView } from "../projects/model.ts";

export type DriftState = "ok" | "missing" | "changed" | "pending";

export interface SnapshotArtifactView extends ArtifactView {
  drift: DriftState;
}

export interface SnapshotDetail {
  id: string;
  title: string;
  note: string;
  createdAt: string;
  project: { title: string; status: string };
  brief: { content: string; sha256: string; bytes: number };
  artifacts: SnapshotArtifactView[];
  drift: { missing: number; changed: number; total: number };
}
