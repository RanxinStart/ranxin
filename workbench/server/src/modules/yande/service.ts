import { type GalleryPost, galleryLimits } from "../../../../shared/yande.ts";
import { AppError } from "../../error.ts";
import { fetchGalleryBytes } from "./network.ts";

export function queryURL(params: URLSearchParams) {
  const page = Number(params.get("page") ?? 1);
  const limit = Number(params.get("limit") ?? 100);
  const tags = (params.get("tags") ?? "").trim();
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    !galleryLimits.some((n) => n === limit) ||
    tags.length > 300
  ) {
    throw new AppError(400, "请检查页码、每页数量和标签长度");
  }
  const url = new URL("https://yande.re/post.json");
  url.searchParams.set("tags", tags);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("page", String(page));
  return url;
}

function webURL(raw: unknown, image = false) {
  if (typeof raw !== "string" || !raw) return "";
  try {
    const url = new URL(raw);
    if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) return "";
    if (image && !["https://assets.yande.re", "https://files.yande.re"].includes(url.origin))
      return "";
    return url.href;
  } catch {
    return "";
  }
}

// 预览地址与原图相同时不作为缩略图或样图下发。
function post(value: unknown): GalleryPost {
  if (!value || typeof value !== "object" || !("id" in value) || !Number.isSafeInteger(value.id)) {
    throw new AppError(502, "图集作品信息不完整");
  }
  const item = value as Record<string, unknown>;
  const original = webURL(item.file_url, true) || webURL(item.jpeg_url, true);
  const jpeg = webURL(item.jpeg_url, true);
  const preview = (raw: unknown) => {
    const url = webURL(raw, true);
    return url && url !== original && url !== jpeg ? url : "";
  };
  return {
    id: Number(item.id),
    tags: typeof item.tags === "string" ? item.tags : "",
    rating: typeof item.rating === "string" ? item.rating : "",
    width: Number(item.width) || 0,
    height: Number(item.height) || 0,
    score: Number(item.score) || 0,
    source: webURL(item.source),
    thumb: preview(item.preview_url),
    sample: preview(item.sample_url),
    original,
    fileSize:
      typeof item.file_size === "number" &&
      Number.isSafeInteger(item.file_size) &&
      item.file_size > 0 &&
      original === webURL(item.file_url, true)
        ? item.file_size
        : undefined,
  };
}

export function readPosts(text: string): GalleryPost[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AppError(502, "图集数据解析失败");
  }
  if (!Array.isArray(data) || data.length > 100) throw new AppError(502, "图集接口返回格式异常");
  return data.map(post);
}

export async function fetchPosts(url: URL, lifetime: AbortSignal, fetcher = fetch) {
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(30000)]);
  const bytes = await fetchGalleryBytes(url.href, 4 * 1024 * 1024, signal, fetcher);
  return readPosts(bytes.toString("utf8"));
}

export function galleryQueries(signal: AbortSignal, load = fetchPosts) {
  const pending = new Map<string, Promise<GalleryPost[]>>();
  const cache = new Map<string, { data: GalleryPost[]; expires: number }>();
  return async (params: URLSearchParams) => {
    const url = queryURL(params);
    const key = url.href;
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.data;
    const previous = pending.get(key);
    if (previous) return previous;
    if (pending.size >= 2) throw new AppError(429, "已有两个查询正在进行，请稍后再试");
    const work = load(url, signal)
      .then((data) => {
        cache.delete(key);
        const first = cache.keys().next().value;
        if (first && cache.size >= 12) cache.delete(first);
        cache.set(key, { data, expires: Date.now() + 120000 });
        return data;
      })
      .finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}
