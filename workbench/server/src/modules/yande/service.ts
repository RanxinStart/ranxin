import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { type GalleryPost, galleryLimits } from "../../../../shared/yande.ts";
import { AppError } from "../../error.ts";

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

// 图片只交给浏览器的 img 标签加载。预览地址与原图相同时不作为缩略图或样图下发。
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
  };
}

export function readPosts(html: string): GalleryPost[] {
  const text = /<pre\b[^>]*>([^<]*)<\/pre>/i.exec(html)?.[1];
  if (!text) throw new AppError(502, "Chrome 未收到图集数据，请稍后重试");
  let data: unknown;
  try {
    data = JSON.parse(
      text.replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"),
    );
  } catch {
    throw new AppError(502, "图集数据解析失败");
  }
  if (!Array.isArray(data) || data.length > 100) throw new AppError(502, "图集接口返回格式异常");
  return data.map(post);
}

const run = promisify(execFile);

async function removeGalleryProfile(dir: string) {
  // Windows 上 Chrome 子进程可能在主进程退出后短暂持有文件句柄。
  for (const wait of [200, 500, 1000, 2000]) {
    await delay(wait);
    try {
      await rm(dir, { recursive: true, force: true });
      return;
    } catch {
      // 等待句柄释放后重试。
    }
  }
  console.warn("图集临时浏览器目录仍被占用");
}

export async function withGalleryChrome<T>(
  runInProfile: (chrome: string, dir: string) => Promise<T>,
) {
  const chrome = ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]
    .map((key) => process.env[key])
    .flatMap((root) => (root ? [join(root, "Google/Chrome/Application/chrome.exe")] : []))
    .find(existsSync);
  if (!chrome) throw new AppError(503, "本机未找到 Google Chrome");
  const dir = await mkdtemp(join(tmpdir(), "workbench-yande-"));
  try {
    return await runInProfile(chrome, dir);
  } finally {
    await removeGalleryProfile(dir);
  }
}

async function fetchPosts(url: URL, signal: AbortSignal) {
  return withGalleryChrome(async (chrome, dir) => {
    try {
      const { stdout } = await run(
        chrome,
        [
          "--headless",
          "--disable-extensions",
          "--no-first-run",
          "--no-default-browser-check",
          "--disable-background-networking",
          `--user-data-dir=${dir}`,
          "--dump-dom",
          url.href,
        ],
        { encoding: "utf8", windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024, signal },
      );
      return readPosts(stdout);
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(502, "Chrome 查询失败或超时，请稍后重试");
    }
  });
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
