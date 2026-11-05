import { ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { genTimestampName } from "./useGilbert";

/** 已保存图片记录（后端 gilbert_images 表） */
export interface GilbertImage {
  id: string;
  cos_key: string;
  cos_url: string;
  filename: string;
  width: number;
  height: number;
  size_bytes: number;
  created_at: string;
}

/** 与后端 GILBERT_MAX_BYTES 保持一致（60MB），前端预检省一次签名请求 */
const MAX_SAVE_BYTES = 60 * 1024 * 1024;

/** 预签名上传 URL 响应 */
interface UploadUrlResponse {
  upload_url: string;
  cos_key: string;
}

/**
 * Gilbert 混淆器已保存图片管理
 *
 * 保存链路（与后端 /api/gilbert-images 对应）：
 *   生成时间戳文件名 → 签发预签名 URL → PUT 上传 PNG → 注册记录（HEAD 权威校验）
 * 与公共 useImageUpload 的差异：不做内容寻址去重，文件名 = 本地时间精确到秒 + 4 位随机字符。
 */
export function useGilbertImages() {
  const images = ref<GilbertImage[]>([]);
  const loading = ref(false);

  /** 拉取已保存列表 */
  async function refresh() {
    loading.value = true;
    try {
      images.value = (await apiClient.get("/gilbert-images")) as unknown as GilbertImage[];
    } catch (err) {
      console.error("加载已保存图片失败:", err);
      throw err;
    } finally {
      loading.value = false;
    }
  }

  /**
   * 保存 PNG 到 COS（完整流程编排）
   *
   * @param blob 当前画布导出的无损 PNG
   * @returns 新写入的记录（调用方负责更新列表）
   */
  async function savePng(blob: Blob, width: number, height: number): Promise<GilbertImage> {
    if (blob.size > MAX_SAVE_BYTES) {
      throw new Error(
        `图片超过大小限制（最大 ${MAX_SAVE_BYTES / 1024 / 1024}MB），请使用更小的源图`,
      );
    }
    const filename = genTimestampName();

    // 1. 签发预签名 URL（后端校验文件名格式 / PNG / 大小）
    const res = (await apiClient.post("/gilbert-images/upload-url", {
      filename,
      content_type: "image/png",
      size_bytes: blob.size,
    })) as unknown as UploadUrlResponse;

    // 2. PUT 上传（Content-Type 必须与签名一致，否则 COS 403）
    const put = await fetch(res.upload_url, {
      method: "PUT",
      body: blob,
      headers: { "Content-Type": "image/png" },
    });
    if (!put.ok) throw new Error(`上传失败: HTTP ${put.status}`);

    // 3. 注册保存记录（后端 HEAD COS 权威校验后幂等写入）
    const rec = (await apiClient.post("/gilbert-images", {
      cos_key: res.cos_key,
      filename,
      width,
      height,
    })) as unknown as GilbertImage;
    return rec;
  }

  /** 删除保存记录（COS 对象保留） */
  async function remove(id: string) {
    await apiClient.delete(`/gilbert-images/${id}`);
    const idx = images.value.findIndex((img) => img.id === id);
    if (idx >= 0) images.value.splice(idx, 1);
  }

  return { images, loading, refresh, savePng, remove };
}
