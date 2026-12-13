import { create, readDir, exists, readFile, size } from "@tauri-apps/plugin-fs";
import { join } from "@tauri-apps/api/path";
import { getImageSnapshot } from "@/rust/fs";
import privacyPlaceholder from "@/assets/images/privacy-placeholder.png";
import { isPrivacyMode } from "@/utils/privacy";

/**
 * 确保目录存在
 * @param path 目录路径
 */
export async function ensureDir(path: string) {
  // 切分路径
  const parts = path.split(/[\\/]/);
  let currentPath = "";
  for (const part of parts) {
    currentPath = await join(currentPath, part);
    try {
      const x = await readDir(currentPath);
      console.log(x);
    } catch (error) {
      console.log(error);
      await create(currentPath);
    }
  }
}

/**
 * 确认文件是否存在
 * @param path 文件路径
 * @returns 文件是否存在
 */
export async function fileExists(path: string): Promise<boolean> {
  try {
    await exists(path);
    return true;
  } catch (error) {
    console.error("🚀 ~ fileExists ~ error:", error);
    return false;
  }
}

/**
 * 保存图片(base64)
 * @param path 图片保存路径
 * @param fileName 图片文件名
 * @param base64 图片base64编码
 * @returns 图片保存路径
 */
type TSaveImageParams = {
  path: string;
  fileName: string;
  base64: string;
};
export async function saveImage(params: TSaveImageParams) {
  let { path, fileName, base64 } = params;
  const ext =
    (() => {
      if (base64.startsWith("data:image/jpeg")) return "jpg";
      if (base64.startsWith("data:image/jpg")) return "jpg";
      if (base64.startsWith("data:image/png")) return "png";
      if (base64.startsWith("data:image/webp")) return "webp";
      if (base64.startsWith("data:image/gif")) return "gif";
    })() || "png";
  // 文件名中包含扩展名时，替换为真实扩展名
  fileName = fileName.replace(/.(jpg|jpeg|png|webp|gif)$/, () => `.${ext}`);

  const filePath = await join(path, fileName);
  const file = await create(filePath);

  const base64Data = (() => {
    if (base64.startsWith("data:")) {
      return base64.split(",")[1];
    }
    return base64;
  })();

  const binaryString = atob(base64Data);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  await file.write(bytes);
  await file.close();
  return filePath;
}

// 获取图片链接
export async function getImageURL(path: string, snapshot: boolean = false) {
  // 隐私模式：在最前面短路，连文件是否存在/多大都不探测，避免泄露路径信息。
  // 返回 asset URL 而不是 blob URL，不需要 createObjectURL，也不会有泄漏。
  if (isPrivacyMode()) return privacyPlaceholder;

  const ext = path.split(".")?.pop()?.toLowerCase() || "png";
  // 过大图片不加载 > 10MB
  const fileSize = await size(path);
  if (fileSize > 10 * 1024 * 1024) return "";
  const file = await (snapshot ? getImageSnapshot(path) : readFile(path));
  const uint8Array = new Uint8Array(file);
  const blob = new Blob([uint8Array], { type: `image/${ext}` });
  return URL.createObjectURL(blob);
}
