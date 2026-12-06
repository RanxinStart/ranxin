import { apiClient } from "@/composables/useApi";
import { useImageUpload } from "@/composables/useImageUpload";
import type { NewPromptImage, PromptChild, ResultFormModalResult } from "./types";

// COS 路径：ranxin-tools/scene-manager/{hash}.{ext}（位图 webp，SVG 为 svg）
const UPLOAD_OPTS = { app: "ranxin-tools", tool: "scene-manager" };

/**
 * 在指定场景下创建结果，并按提交内容上传注册图片。
 *
 * 统一走 uploadImage：SVG / WebP 输入直传原始字节（保留矢量与画质），
 * 其他位图转 WebP；hash 与首次上传一致 → 后端去重命中 → 直接复用 COS 对象。
 */
export async function createResultWithImages(
  parentId: string,
  payload: ResultFormModalResult,
): Promise<PromptChild> {
  const child = (await apiClient.post(`/prompt-items/${parentId}/results`, {
    current_prompt: payload.current_prompt,
  })) as PromptChild;

  const { uploadImage } = useImageUpload();
  const imagesToRegister: NewPromptImage[] = [];

  const inputImageFiles = payload.inputImageFiles || [];
  for (let i = 0; i < inputImageFiles.length; i++) {
    const uploaded = await uploadImage(inputImageFiles[i], UPLOAD_OPTS);
    imagesToRegister.push({
      cos_key: uploaded.cos_key,
      cos_url: uploaded.cos_url,
      filename: uploaded.filename,
      image_type: "input",
      sort_order: i,
      content_hash: uploaded.content_hash,
    });
  }

  if (payload.outputImageFile) {
    const uploaded = await uploadImage(payload.outputImageFile, UPLOAD_OPTS);
    imagesToRegister.push({
      cos_key: uploaded.cos_key,
      cos_url: uploaded.cos_url,
      filename: uploaded.filename,
      image_type: "output",
      sort_order: 0,
      content_hash: uploaded.content_hash,
    });
  }

  if (imagesToRegister.length > 0) {
    await apiClient.post(`/prompt-items/${child.id}/images`, imagesToRegister);
  }

  return child;
}
