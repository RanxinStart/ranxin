import type { ArtifactView } from "@/types/workbench";

export function canPreviewArtifact(artifact: ArtifactView): boolean {
  return Boolean(
    artifact.previewUrl ||
      ((artifact.kind === "json" || artifact.kind === "video") && artifact.fileUrl),
  );
}
