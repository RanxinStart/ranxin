import { useFunctionComponent } from "@stardev/fn-component-gen";
import { markRaw, onBeforeUnmount, watch } from "vue";
import { useRoute } from "vue-router";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { useWindowView } from "@/composables/windowView";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import { requestMedia } from "@/lib/mediaViewer";
import ArtifactPreview from "@/popup/artifact/ArtifactPreview.vue";
import type { ArtifactView } from "@/types/workbench";

export function useArtifactPreview(setError: (message: string) => void) {
  const route = useRoute();
  const view = useWindowView();
  const requestWindow = useWindowCommands();
  let controller: AbortController | null = null;
  let trigger: HTMLElement | null = null;

  async function openPreview(artifact: ArtifactView, source: EventTarget | null) {
    if (!canPreviewArtifact(artifact)) return;
    setError("");
    if (artifact.kind === "image" || artifact.kind === "svg" || artifact.kind === "video") {
      const target = requestMedia(artifact);
      if (target) requestWindow({ type: "open", target });
      else setError("无法打开该文件。请检查资源是否已登记并落盘。");
      return;
    }
    if (artifact.kind !== "json" || controller) return;
    trigger = source instanceof HTMLElement ? source : null;
    const active = new AbortController();
    controller = active;
    try {
      await useFunctionComponent({
        viewId: view ?? "default",
        component: markRaw(ArtifactPreview),
        props: { artifact, signal: active.signal },
      });
    } catch {
      // 预览被关闭，无需额外处理。
    } finally {
      controller = null;
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
      trigger = null;
    }
  }

  watch(
    () => route.fullPath,
    () => controller?.abort("back"),
  );
  onBeforeUnmount(() => controller?.abort("back"));

  return openPreview;
}
