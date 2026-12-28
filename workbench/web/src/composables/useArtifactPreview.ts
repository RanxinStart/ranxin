import { useWindowCommands } from "@/composables/useWindowCommands";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import { requestMedia } from "@/lib/mediaViewer";
import { requestTextViewer } from "@/lib/textViewer";
import type { ArtifactView } from "@/types/workbench";

export function useArtifactPreview(setError: (message: string) => void) {
  const requestWindow = useWindowCommands();
  return function openPreview(artifact: ArtifactView, _source: EventTarget | null) {
    if (!canPreviewArtifact(artifact)) return;
    setError("");
    const target =
      artifact.kind === "image" || artifact.kind === "svg" || artifact.kind === "video"
        ? requestMedia(artifact)
        : requestTextViewer(artifact);
    if (target) requestWindow({ type: "open", target });
    else setError("无法打开该文件。请检查资源是否已登记并落盘。");
  };
}
