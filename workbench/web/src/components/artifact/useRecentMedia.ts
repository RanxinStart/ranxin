import { onScopeDispose, ref } from "vue";
import { errorMessage, fetchProject } from "@/api";
import type { MediaVisit } from "@/lib/mediaHistory";
import { requestMedia, type ViewerKind, viewerSource } from "@/lib/mediaViewer";

export function useRecentMedia(kind: ViewerKind) {
  const historyError = ref("");
  const historyBusy = ref("");
  const autoPlay = ref("");
  let sequence = 0;
  function cancel() {
    sequence++;
    historyBusy.value = "";
    historyError.value = "";
    autoPlay.value = "";
  }
  onScopeDispose(cancel);
  async function openHistory(entry: MediaVisit) {
    const id = ++sequence;
    historyBusy.value = entry.project + "/" + entry.artifact;
    historyError.value = "";
    try {
      const project = await fetchProject(entry.project);
      if (id !== sequence) return;
      const item = project.artifacts.find((file) => file.id === entry.artifact);
      const source = item && viewerSource(item);
      if (
        !item ||
        !source ||
        source.project !== entry.project ||
        source.kind !== kind ||
        !requestMedia(item)
      ) {
        historyError.value = "这个文件已移除、尚未保存，或不再属于此查看器。";
        return;
      }
      if (kind === "video") autoPlay.value = item.id;
    } catch (error) {
      if (id === sequence) historyError.value = errorMessage(error);
    } finally {
      if (id === sequence) historyBusy.value = "";
    }
  }
  return { historyError, historyBusy, autoPlay, openHistory, cancel };
}
