/**
 * 图片上传前压缩转换为 WebP 格式
 *
 * 代际损失防护：若输入已是 WebP，跳过 canvas 重编码，直接复用原始字节流。
 * 这样：
 *   1. 避免有损压缩累积导致的质量退化
 *   2. hash 基于原始字节计算，与首次上传一致 → 后端去重自动命中，跳过重复上传
 */

/**
 * 将图片文件转换为 WebP 格式
 *
 * - 输入非 WebP（PNG/JPEG 等）：走 canvas 重编码为 WebP
 * - 输入已是 WebP：直接复用原字节流，只算 hash（零代际损失）
 *
 * @param file 原始图片文件
 * @param quality 压缩质量，默认 0.85（仅对非 WebP 输入生效）
 * @returns 转换后的 WebP Blob、新文件名和内容 hash
 */
export async function convertToWebP(
  file: File,
  quality = 0.85,
): Promise<{ blob: Blob; filename: string; hash: string }> {
  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";

  // 已是 WebP：跳过重编码，避免代际损失
  if (file.type === "image/webp") {
    const hash = await computeSHA256(file);
    return { blob: file, filename: `${baseName}.webp`, hash };
  }

  // 其他格式：解码 → canvas → 重编码为 WebP
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 2D 上下文");
  ctx.drawImage(bitmap, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob 返回 null"))),
      "image/webp",
      quality,
    );
  });

  // 计算 SHA-256 hash（基于 WebP blob 内容，跨浏览器一致）
  const hash = await computeSHA256(blob);

  return { blob, filename: `${baseName}.webp`, hash };
}

/**
 * 计算 Blob 内容的 SHA-256 hash（十六进制字符串）
 */
export async function computeSHA256(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
