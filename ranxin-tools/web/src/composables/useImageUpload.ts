import { apiClient } from "@/composables/useApi";
import { prepareImageForUpload } from "@/utils/image";

export interface UploadedImage {
  cos_key: string;
  cos_url: string;
  filename: string;
  content_hash: string;
}

export interface UploadOptions {
  /** COS 路径中的应用层级，如 ranxin-tools */
  app: string;
  /** COS 路径中的工具层级，如 scene-manager */
  tool: string;
}

interface ImageUploadCheckResponse {
  exists: boolean;
  cos_key: string;
  cos_url: string;
  upload_url: string;
}

/**
 * 公共图片上传 composable
 *
 * 统一封装「预处理 → 算 hash → 查重 → 上传 → 确认」完整流程，
 * 所有需要图片上传的模块都应使用此 composable，由公共上传层负责去重。
 *
 * 预处理策略（见 utils/image.ts）：
 *   - SVG / WebP 直传原始字节：保留矢量特性、避免有损代际损失
 *   - 其他位图转 WebP
 *
 * 去重策略：基于最终上传字节的 SHA-256 内容 hash。
 *   - 同一浏览器同一图片的预处理结果是确定性的，hash 一致
 *   - 后端在 uploaded_images 注册表中按 hash 查重，命中则直接复用 cos_url
 *   - 未命中时返回预签名 URL，前端 PUT 成功后调用 /uploads/confirm 写入注册表
 */
export function useImageUpload() {
  /**
   * 上传单张图片（自动去重）
   *
   * @param file 原始图片文件
   * @param options app / tool 决定 COS 路径前缀
   * @returns cos_key、cos_url、filename、content_hash
   */
  async function uploadImage(file: File, options: UploadOptions): Promise<UploadedImage> {
    const { blob, filename, hash, contentType } = await prepareImageForUpload(file);

    // 1. 查重：后端检查全局 uploaded_images 注册表（含大小申报，超限直接拦截）
    const res = (await apiClient.post("/uploads/image", {
      content_hash: hash,
      content_type: contentType,
      app: options.app,
      tool: options.tool,
      size_bytes: blob.size,
    })) as unknown as ImageUploadCheckResponse;

    // 2. 已存在则直接复用，跳过上传
    if (res.exists) {
      return { cos_key: res.cos_key, cos_url: res.cos_url, filename, content_hash: hash };
    }

    // 3. 不存在则 PUT 上传到 COS（Content-Type 参与签名，必须与申请时一致）
    const uploadRes = await fetch(res.upload_url, {
      method: "PUT",
      body: blob,
      headers: { "Content-Type": contentType },
    });
    if (!uploadRes.ok) throw new Error(`Upload failed: ${uploadRes.status}`);

    // 4. 确认上传成功，写入全局注册表（供后续去重）
    await apiClient.post("/uploads/confirm", {
      content_hash: hash,
      cos_key: res.cos_key,
      cos_url: res.cos_url,
      content_type: contentType,
      size_bytes: blob.size,
      app: options.app,
      tool: options.tool,
    });

    return { cos_key: res.cos_key, cos_url: res.cos_url, filename, content_hash: hash };
  }

  return { uploadImage };
}
