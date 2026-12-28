import { extensionForContentType } from "@/utils/image";
import { TRAY_DRAG_MIME, useClipboardTray } from "./useClipboardTray";

/**
 * 拖拽上传协议常量 & 统一 drop 提取器
 *
 * 把「从 drop 事件提取图片 File」的逻辑集中到一处，目标上传区只需
 * 调用 extractImagesFromDrop，即可统一处理三种来源：
 *   1. 工具坞·剪切板暂存盘（TRAY_DRAG_MIME → item id → File）
 *   2. 工具坞·参考图库（REFERENCE_DRAG_MIME → cos_url → fetch → File）
 *   3. 系统外部文件直接拖入（dataTransfer.files）
 *
 * 代际损失防护：参考图库来源 fetch 回来的 WebP / SVG File 传入
 * prepareImageForUpload 时会被直传（跳过重编码），hash 与首次上传一致，
 * 后端去重命中，直接复用 COS 对象，零质量损失、零重复上传。
 */

/** 参考图库拖拽出库时写入 dataTransfer 的自定义 MIME，值为元数据 JSON */
export const REFERENCE_DRAG_MIME = "application/x-ranxin-reference-image";

/** 参考图库拖出时携带的元数据 */
export interface ReferenceDragMeta {
  cos_url: string;
  filename: string;
}

/**
 * 将远程 URL 图片转换为 File 对象（参考图库拖出 → fetch → File）。
 * 本地开发时 COS 的 CORS 白名单不含 127.0.0.1，改走 Vite 同源代理；
 * 生产构建下 import.meta.env.DEV 为 false，仍直连原始 cos_url。
 */
function resolveFetchUrl(url: string): string {
  if (!import.meta.env.DEV) return url;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "cos.ranxin.cc") {
      return `/cos-proxy${parsed.pathname}${parsed.search}`;
    }
  } catch {
    // 非法 URL 交给 fetch 自行报错
  }
  return url;
}

async function urlToFile(url: string, filename: string): Promise<File> {
  const res = await fetch(resolveFetchUrl(url));
  if (!res.ok) throw new Error(`fetch image failed: ${res.status}`);
  const blob = await res.blob();
  const ext = extensionForContentType(blob.type);
  const name = filename.includes(".") ? filename : `${filename}.${ext}`;
  return new File([blob], name, { type: blob.type || "image/webp" });
}

/**
 * 从 drop 事件提取图片 File 数组（统一处理三种拖拽来源）
 */
export async function extractImagesFromDrop(e: DragEvent): Promise<File[]> {
  const dt = e.dataTransfer;
  if (!dt) return [];

  // 1. 剪切板暂存盘：通过 item id 回查单例
  const trayId = dt.getData(TRAY_DRAG_MIME);
  if (trayId) {
    const { getItem } = useClipboardTray();
    const item = await getItem(trayId);
    if (item) return [item.file];
  }

  // 2. 参考图库：fetch cos_url 转 File（后续走正常上传链路，SVG / WebP 会直传）
  const refPayload = dt.getData(REFERENCE_DRAG_MIME);
  if (refPayload) {
    try {
      const meta = JSON.parse(refPayload) as ReferenceDragMeta;
      if (meta.cos_url) {
        const file = await urlToFile(meta.cos_url, meta.filename || "reference");
        return [file];
      }
    } catch (err) {
      console.error("reference image fetch failed:", err);
    }
  }

  // 3. 外部文件直接拖入
  return Array.from(dt.files || []).filter((f) => f.type.startsWith("image/"));
}
