import { computed, getCurrentScope, ref, watch } from "vue";
import { sessionVersion } from "../../../auth/useAuth";
import { deleteSavedImage, listSavedImages, saveImagePng } from "../api";
import {
  type GilbertImage,
  isGalleryPreviewUnavailable,
  parseSavedImages,
} from "./savedImageRecords";

export type { GilbertImage } from "./savedImageRecords";

/** 只有当前会话的最新请求能更新图库，隔离预览不能启用保存。 */
export function useGilbertImages() {
  const images = ref<GilbertImage[]>([]);
  const loading = ref(false);
  const savedError = ref("");
  const cloudStatus = ref<"checking" | "ready" | "preview">("checking");
  const canSaveToCos = computed(() => cloudStatus.value === "ready");
  let revision = 0;

  async function refresh() {
    const request = ++revision;
    const session = sessionVersion.value;
    const isCurrent = () => request === revision && session === sessionVersion.value;
    loading.value = true;
    try {
      const list = await listSavedImages();
      if (!isCurrent()) return;
      images.value = list;
      savedError.value = "";
      cloudStatus.value = "ready";
    } catch (err) {
      if (!isCurrent()) return;
      if (isGalleryPreviewUnavailable(err)) {
        images.value = [];
        cloudStatus.value = "preview";
      } else if (cloudStatus.value === "checking") {
        cloudStatus.value = "ready";
      }
      savedError.value = err instanceof Error ? err.message : "云端图片列表读取失败";
    } finally {
      if (request === revision) loading.value = false;
    }
  }

  if (getCurrentScope()) {
    watch(
      sessionVersion,
      () => {
        images.value = [];
        savedError.value = "";
        cloudStatus.value = "checking";
        void refresh();
      },
      { flush: "sync" },
    );
  }

  function updateList(list: GilbertImage[]) {
    const shouldRefresh = loading.value || !!savedError.value;
    revision++;
    loading.value = false;
    images.value = list;
    if (shouldRefresh) void refresh();
  }

  async function savePng(blob: Blob, width: number, height: number, session: number) {
    const record = await saveImagePng(blob, width, height, session);
    if (session !== sessionVersion.value) throw new Error("登录身份已改变，请刷新图库后重试");
    updateList(parseSavedImages([record, ...images.value]));
    return record;
  }

  /** 删除数据库记录，不删除 COS 原对象。 */
  async function remove(id: string, session = sessionVersion.value) {
    await deleteSavedImage(id, session);
    if (session !== sessionVersion.value) throw new Error("登录身份已改变，请刷新图库后重试");
    updateList(images.value.filter((image) => image.id !== id));
  }

  return { images, loading, savedError, canSaveToCos, refresh, savePng, remove };
}
