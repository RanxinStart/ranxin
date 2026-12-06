/**
 * 图片上传前的统一预处理 + 剪贴板/位图转换工具
 *
 * 上传两条通道：
 *   1. 直传（SVG / WebP）：复用原始字节，保留矢量特性与零代际损失
 *   2. 重编码（PNG / JPEG / GIF / AVIF 等位图）：canvas 转 WebP
 *
 * hash 始终基于最终上传字节计算，与首次上传一致才能命后端内容寻址去重。
 */

/** 允许上传的图片 MIME → 落库/落 COS 的扩展名（与后端白名单保持一致） */
const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/avif": "avif",
};

/** 需要保留原始字节的格式：SVG 是矢量，WebP 再编码会产生代际损失 */
const PASSTHROUGH_TYPES = new Set(["image/svg+xml", "image/webp"]);

export interface PreparedImage {
  /** 实际要 PUT 到 COS 的字节 */
  blob: Blob;
  /** 写入业务表展示的文件名，扩展名与 contentType 一致 */
  filename: string;
  /** 最终上传字节的 SHA-256（十六进制） */
  hash: string;
  /** 上传与登记使用的 MIME，需与 COS 对象扩展名对应 */
  contentType: string;
}

/** 按 MIME 取扩展名，未知类型回退 webp */
export function extensionForContentType(contentType: string): string {
  return EXTENSION_BY_CONTENT_TYPE[contentType.split(";")[0].trim().toLowerCase()] || "webp";
}

/** 判断文件是否应按 SVG 处理：优先 MIME，其次按扩展名兜底（部分来源 type 为空） */
function isSvgFile(file: File): boolean {
  if (file.type === "image/svg+xml") return true;
  return !file.type && /\.svg$/i.test(file.name);
}

/** SVG 结构校验：必须是可解析且根节点为 <svg> 的 XML，避免把坏文件存进归档 */
async function assertValidSvg(file: File): Promise<void> {
  const text = await file.text();
  if (!text.trim()) throw new Error("SVG 文件内容为空");
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const failed = doc.querySelector("parsererror");
  if (failed || doc.documentElement.nodeName.toLowerCase() !== "svg") {
    throw new Error("SVG 文件无法解析");
  }
}

/**
 * 图片上传预处理
 *
 * - SVG：直传原始字节（保持矢量，放大不糊）
 * - WebP：直传原始字节（避免有损重编码累积）
 * - 其他位图：解码 → canvas → 重编码为 WebP
 *
 * SVG 在本应用中只通过 `<img>` 展示，脚本不会执行；不做内容改写以保证归档与原图一致。
 *
 * @param file 原始图片文件
 * @param quality WebP 压缩质量，默认 0.85（仅对重编码通道生效）
 */
export async function prepareImageForUpload(file: File, quality = 0.85): Promise<PreparedImage> {
  const baseName = file.name.replace(/\.[^.]+$/, "") || "image";

  if (isSvgFile(file)) {
    await assertValidSvg(file);
    const contentType = "image/svg+xml";
    const hash = await computeSHA256(file);
    return { blob: file, filename: `${baseName}.svg`, hash, contentType };
  }

  if (PASSTHROUGH_TYPES.has(file.type)) {
    const hash = await computeSHA256(file);
    return { blob: file, filename: `${baseName}.webp`, hash, contentType: "image/webp" };
  }

  const bitmap = await createImageBitmap(file);
  let blob: Blob;
  try {
    blob = await bitmapToWebP(bitmap, quality);
  } finally {
    bitmap.close();
  }

  const hash = await computeSHA256(blob);
  return { blob, filename: `${baseName}.webp`, hash, contentType: "image/webp" };
}

/** ImageBitmap → WebP Blob */
async function bitmapToWebP(bitmap: ImageBitmap, quality: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 2D 上下文");
  ctx.drawImage(bitmap, 0, 0);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob 返回 null"))),
      "image/webp",
      quality,
    );
  });
}

/**
 * 任意图片 Blob 转 PNG
 *
 * 系统剪贴板对 image/png 支持最广。`createImageBitmap` 在 Chromium 下不支持 SVG，
 * 因此 SVG（以及 bitmap 解码失败的输入）回退到 `<img>` + canvas 的栅格化路径。
 */
export async function imageBlobToPng(input: Blob): Promise<Blob> {
  if (input.type === "image/png") return input;

  if (input.type !== "image/svg+xml") {
    try {
      const bitmap = await createImageBitmap(input);
      try {
        return await canvasToPng(bitmap.width, bitmap.height, (ctx) => ctx.drawImage(bitmap, 0, 0));
      } finally {
        bitmap.close();
      }
    } catch {
      // 落到下面的 <img> 路径
    }
  }

  return await rasterizeToPng(input);
}

/** `<img>` + canvas 栅格化（支持 SVG；无固有尺寸时按 1024 渲染） */
async function rasterizeToPng(input: Blob): Promise<Blob> {
  const url = URL.createObjectURL(input);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("图片无法解析"));
      img.src = url;
    });
    const width = Math.max(1, img.naturalWidth || 1024);
    const height = Math.max(1, img.naturalHeight || 1024);
    return await canvasToPng(width, height, (ctx) => ctx.drawImage(img, 0, 0, width, height));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** 建画布 → 绘制 → 导出 PNG */
async function canvasToPng(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法创建 2D 上下文");
  draw(ctx);
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob 返回 null"))), "image/png");
  });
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
