const TYPES: Record<string, string> = {
  ".avif": "image/avif",
  ".css": "text/css; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".gif": "image/gif",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".htm": "text/html; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".otf": "font/otf",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".wav": "audio/wav",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".yaml": "text/yaml; charset=utf-8",
  ".yml": "text/yaml; charset=utf-8",
  ".zip": "application/zip",
};

export const PREVIEW_IMAGE = /\.(?:png|jpe?g|webp|gif|avif)$/i;
export const HTML_FILE = /\.html?$/i;

export function contentTypeOf(filePath: string): string {
  const index = filePath.lastIndexOf(".");
  const extension = index >= 0 ? filePath.slice(index).toLowerCase() : "";
  return TYPES[extension] ?? "application/octet-stream";
}

export function isPreviewImage(filePath: string): boolean {
  return PREVIEW_IMAGE.test(filePath);
}

export function isMp4(filePath: string): boolean {
  return /\.mp4$/i.test(filePath);
}

export function isSvg(filePath: string): boolean {
  return /\.svg$/i.test(filePath);
}

export function isJson(filePath: string): boolean {
  return /\.json$/i.test(filePath);
}

export function isHtml(filePath: string): boolean {
  return HTML_FILE.test(filePath);
}
