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
const previewUnavailableMessages = new Set([
  "当前预览未连接云端图片服务",
  "当前预览未连接工具 API，请在已连接服务的页面操作",
]);

export function isGalleryPreviewUnavailable(error: unknown): boolean {
  return error instanceof Error && previewUnavailableMessages.has(error.message);
}

export function parseSavedImageUpload(value: unknown): { upload_url: string; cos_key: string } {
  if (typeof value !== "object" || value === null) throw new Error("云端上传接口不可用");
  const { upload_url, cos_key } = value as { upload_url?: unknown; cos_key?: unknown };
  if (
    typeof upload_url === "string" &&
    /^https:\/\//i.test(upload_url) &&
    typeof cos_key === "string" &&
    cos_key.trim()
  ) {
    try {
      const url = new URL(upload_url);
      if (!url.username && !url.password) return { upload_url, cos_key };
    } catch {
      // 统一提示，不回显签名 URL。
    }
  }
  throw new Error("云端上传响应格式异常");
}

export function requireSavedImageRemoval(value: unknown): void {
  if (
    typeof value !== "object" ||
    value === null ||
    (value as { success?: unknown }).success !== true
  ) {
    throw new Error("云端删除未确认，列表未更新");
  }
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
    );
  } catch {
    return false;
  }
}
function isRecord(value: unknown): value is GilbertImage {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Partial<GilbertImage>;
  return (
    typeof row.id === "string" &&
    row.id.length > 0 &&
    typeof row.cos_key === "string" &&
    row.cos_key.length > 0 &&
    isHttpUrl(row.cos_url) &&
    typeof row.filename === "string" &&
    row.filename.length > 0 &&
    typeof row.width === "number" &&
    Number.isInteger(row.width) &&
    row.width > 0 &&
    typeof row.height === "number" &&
    Number.isInteger(row.height) &&
    row.height > 0 &&
    typeof row.size_bytes === "number" &&
    Number.isFinite(row.size_bytes) &&
    row.size_bytes >= 0 &&
    typeof row.created_at === "string" &&
    Number.isFinite(Date.parse(row.created_at))
  );
}
export function parseSavedImage(value: unknown): GilbertImage {
  if (!isRecord(value)) throw new Error("图片记录格式异常，未更新云端列表");
  return value;
}
export function parseSavedImages(value: unknown): GilbertImage[] {
  if (typeof value === "string" && /^\s*<(?:!doctype|html)/i.test(value))
    throw new Error("当前预览未连接云端图片服务");
  if (!Array.isArray(value)) throw new Error("云端图片列表响应格式异常");
  const ids = new Set<string>(),
    keys = new Set<string>(),
    out: GilbertImage[] = [];
  for (const entry of value) {
    const image = parseSavedImage(entry);
    if (ids.has(image.id) || keys.has(image.cos_key)) continue;
    ids.add(image.id);
    keys.add(image.cos_key);
    out.push(image);
  }
  return out;
}

export function savedImageTime(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 允许用户粘贴卡片上的像素尺寸或本地日期时间。 */
export function filterSavedImages(images: GilbertImage[], query: string): GilbertImage[] {
  const term = query
    .trim()
    .toLowerCase()
    .replace(/\s*[×x]\s*/g, "x");
  if (!term) return images;
  return images.filter(
    (image) =>
      image.filename.toLowerCase().includes(term) ||
      `${image.width}x${image.height}`.includes(term) ||
      savedImageTime(image.created_at).includes(term),
  );
}
