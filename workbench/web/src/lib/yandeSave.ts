export type SaveFormat = "original" | "webp" | "jpeg" | "png";
export type SaveTarget = { id: number; url: string };
export interface SaveOptions {
  shortcut: "Alt" | "Control" | "Shift";
  format: SaveFormat;
  quality: number;
  keepSmaller: boolean;
  pattern: string;
  regex: string;
  flags: string;
  replacement: string;
}

export const defaultSaveOptions: SaveOptions = {
  shortcut: "Alt",
  format: "original",
  quality: 80,
  keepSmaller: true,
  pattern: "yande_{id}",
  regex: "",
  flags: "g",
  replacement: "",
};

// 仅迁移原先未自定义的默认命名，保留用户另设的模板与正则。
export function migrateSaveOptions(settings: SaveOptions): SaveOptions {
  return settings.pattern === "{YYYY}{MM}{DD}_{name}" && !settings.regex
    ? { ...settings, pattern: defaultSaveOptions.pattern }
    : settings;
}

export function imageName(target: SaveTarget, settings: SaveOptions, now = new Date()) {
  const raw = new URL(target.url).pathname.split("/").pop() || "image";
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {}
  name = name.replace(/\.[^.]+$/, "");
  if (settings.regex) {
    try {
      name = name.replace(new RegExp(settings.regex, settings.flags), settings.replacement);
    } catch {
      throw Error("正则表达式或标志无效");
    }
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const fields: Record<string, string> = {
    YYYY: String(now.getFullYear()),
    MM: pad(now.getMonth() + 1),
    DD: pad(now.getDate()),
    hh: pad(now.getHours()),
    mm: pad(now.getMinutes()),
    ss: pad(now.getSeconds()),
    name,
    domain: "yande.re",
    id: String(target.id),
  };
  const expanded = settings.pattern.replace(
    /\{(YYYY|MM|DD|hh|mm|ss|id|name|domain)\}/g,
    (_, key: string) => fields[key] ?? "",
  );
  let base =
    expanded
      .replace(/[\p{Cc}<>:"/\\|?*]/gu, "_")
      .trim()
      .slice(0, 140)
      .replace(/[. ]+$/g, "") || "image";
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(base)) base = `_${base}`;
  return base;
}

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/bmp": "bmp",
  "image/x-icon": "ico",
};

export async function prepareImage(blob: Blob, options: SaveOptions) {
  const extension = extensions[blob.type];
  if (!extension) throw Error("不支持的图片格式");
  if (options.format === "original") return { blob, extension, kept: false };
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("无法创建图片画布");
    if (options.format === "jpeg") {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, bitmap.width, bitmap.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    const type = `image/${options.format}`;
    const converted = await canvas.convertToBlob({
      type,
      quality: Math.max(0, Math.min(100, options.quality)) / 100,
    });
    if (converted.type !== type) throw Error("当前浏览器不支持该格式的编码");
    if (options.keepSmaller && converted.size > blob.size) return { blob, extension, kept: true };
    return { blob: converted, extension: extensions[type] ?? options.format, kept: false };
  } finally {
    bitmap.close();
  }
}

export async function writeImage(
  dir: FileSystemDirectoryHandle,
  base: string,
  image: { blob: Blob; extension: string },
) {
  for (let i = 0; i < 10000; i++) {
    const filename = `${base + (i ? ` (${i})` : "")}.${image.extension}`;
    try {
      await dir.getFileHandle(filename);
      continue;
    } catch (e) {
      if (!(e instanceof DOMException) || e.name !== "NotFoundError") throw e;
    }
    const handle = await dir.getFileHandle(filename, { create: true });
    const stream = await handle.createWritable();
    try {
      await stream.write(image.blob);
      await stream.close();
    } catch (e) {
      await stream.abort().catch(() => {});
      throw e;
    }
    return filename;
  }
  throw Error("同名文件过多，请调整命名模板");
}
