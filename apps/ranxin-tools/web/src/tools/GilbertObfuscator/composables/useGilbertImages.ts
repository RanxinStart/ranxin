import { computed, ref } from "vue";
import { sessionVersion } from "../../../auth/useAuth";
import { apiClient } from "../../../composables/useApi";
import {
  type GilbertImage,
  isGalleryPreviewUnavailable,
  parseSavedImage,
  parseSavedImages,
  parseSavedImageUpload,
  requireSavedImageRemoval,
} from "./savedImageRecords";
import { genTimestampName } from "./useGilbert";

export type { GilbertImage } from "./savedImageRecords";

const MAX_SAVE_BYTES = 60 * 1024 * 1024;

/** 只接收经验证的业务记录，不把隔离预览返回的 HTML 作为列表。 */
export function useGilbertImages() {
  const images = ref<GilbertImage[]>([]);
  const loading = ref(false);
  const savedError = ref("");
  const cloudStatus = ref<"checking" | "ready" | "preview">("checking");
  const canSaveToCos = computed(() => cloudStatus.value === "ready");
  let revision = 0;

  async function refresh() {
    const request = ++revision;
    loading.value = true;
    try {
      const response: unknown = await apiClient.get("/gilbert-images");
      if (request === revision) {
        images.value = parseSavedImages(response);
        savedError.value = "";
        cloudStatus.value = "ready";
      }
    } catch (err) {
      if (request === revision) {
        if (isGalleryPreviewUnavailable(err)) {
          images.value = [];
          cloudStatus.value = "preview";
        } else if (cloudStatus.value === "checking") {
          cloudStatus.value = "ready";
        }
        savedError.value = err instanceof Error ? err.message : "云端图片列表读取失败";
      }
    } finally {
      if (request === revision) loading.value = false;
    }
  }

  function insertSaved(record: GilbertImage) {
    revision++;
    loading.value = false;
    images.value = parseSavedImages([record, ...images.value]);
  }

  /** 预签名、PUT、注册均需成功后才展示已保存记录。 */
  async function savePng(
    blob: Blob,
    width: number,
    height: number,
    session: number,
  ): Promise<GilbertImage> {
    const config = { toolsSessionVersion: session };
    if (blob.size > MAX_SAVE_BYTES) {
      throw new Error(
        `图片超过大小限制（最大 ${MAX_SAVE_BYTES / 1024 / 1024}MB），请使用更小的源图`,
      );
    }
    const filename = genTimestampName();
    const raw: unknown = await apiClient.post(
      "/gilbert-images/upload-url",
      {
        filename,
        content_type: "image/png",
        size_bytes: blob.size,
      },
      config,
    );
    const res = parseSavedImageUpload(raw);
    if (session !== sessionVersion.value) throw new Error("登录身份已改变，未保存");
    const put = await fetch(res.upload_url, {
      method: "PUT",
      credentials: "omit",
      redirect: "error",
      headers: { "Content-Type": "image/png" },
      body: blob,
    });
    if (!put.ok) throw new Error(`上传失败: HTTP ${put.status}`);
    const rec = parseSavedImage(
      await apiClient.post(
        "/gilbert-images",
        { cos_key: res.cos_key, filename, width, height },
        config,
      ),
    );
    if (
      rec.cos_key !== res.cos_key ||
      rec.filename !== filename ||
      rec.width !== width ||
      rec.height !== height
    ) {
      throw new Error("云端返回的保存记录与请求不一致，请刷新列表确认");
    }
    const shouldRefresh = loading.value || !!savedError.value;
    insertSaved(rec);
    if (shouldRefresh) void refresh();
    return rec;
  }

  /** 删除数据库记录，不删除 COS 原对象。 */
  async function remove(id: string): Promise<void> {
    requireSavedImageRemoval(await apiClient.delete(`/gilbert-images/${encodeURIComponent(id)}`));
    const shouldRefresh = loading.value;
    revision++;
    loading.value = false;
    images.value = images.value.filter((x) => x.id !== id);
    if (shouldRefresh) void refresh();
  }
  return { images, loading, savedError, canSaveToCos, refresh, savePng, remove };
}
