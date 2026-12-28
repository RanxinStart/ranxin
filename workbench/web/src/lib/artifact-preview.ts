import type { ArtifactView } from "@/types/workbench";
import { textViewerSource } from "./textViewer";

export function canPreviewArtifact(artifact: ArtifactView): boolean {
  return Boolean(
    artifact.previewUrl ||
      (artifact.kind === "video" && artifact.fileUrl) ||
      textViewerSource(artifact),
  );
}
