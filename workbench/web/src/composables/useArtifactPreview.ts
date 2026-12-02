import { useFunctionComponent } from "@stardev/fn-component-gen";
import { markRaw, onBeforeUnmount, watch } from "vue";
import { useRoute } from "vue-router";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import ArtifactPreview from "@/popup/artifact/ArtifactPreview.vue";
import type { ArtifactView } from "@/types/workbench";

export function useArtifactPreview(setError: (message: string) => void) {
  const route = useRoute();
  let active: AbortController | null = null;
  watch(
    () => route.fullPath,
    () => active?.abort(),
  );
  onBeforeUnmount(() => active?.abort());

  return async function openPreview(
    artifact: ArtifactView,
    trigger: EventTarget | null,
  ): Promise<void> {
    if (!canPreviewArtifact(artifact) || active) return;
    const controller = new AbortController();
    active = controller;
    setError("");
    try {
      await useFunctionComponent({
        component: markRaw(ArtifactPreview),
        props: { artifact, signal: controller.signal },
      });
    } catch (reason) {
      if (reason === "back") controller.abort("back");
      if (reason !== "cancel" && reason !== "back") setError("无法打开预览，请重试。");
    } finally {
      active = null;
      if (!controller.signal.aborted && trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    }
  };
}
