import { Readable } from "node:stream";
import { thumbnailBatchSize } from "../../../../shared/yande.ts";
import { AppError } from "../../error.ts";
import { fetchGalleryBytes } from "./network.ts";

const limit = 100 * 1024 * 1024;
const thumbnail =
  /^https:\/\/assets\.yande\.re\/data\/preview\/[\da-f]{2}\/[\da-f]{2}\/[\da-f]{32}\.\w+$/i;

export function thumbnailAddresses(raw: unknown): string[] {
  if (
    !Array.isArray(raw) ||
    !raw.length ||
    raw.length > thumbnailBatchSize ||
    !raw.every((url) => typeof url === "string" && url.length < 256 && thumbnail.test(url))
  )
    throw new AppError(400, "请提供一批有效的图集缩略图地址");
  return raw;
}

export function imageAddress(raw: unknown) {
  if (typeof raw === "string" && raw.length <= 4096) {
    const file =
      /^https:\/\/files\.yande\.re\/(?:image|sample|jpeg)\/[\da-f]{32}\/[^/?#\\\s]+\.(?:png|jpe?g|gif|avif|webp|bmp)$/i;
    if ((thumbnail.test(raw) || file.test(raw)) && !/%(?:2f|5c|00)/i.test(raw)) return raw;
  }
  throw new AppError(400, "请选择图集中的有效图片");
}

export function imageType(bytes: Buffer) {
  const sig = bytes.subarray(0, 12).toString("hex");
  if (sig.startsWith("ffd8ff")) return "image/jpeg";
  if (sig.startsWith("89504e470d0a1a0a")) return "image/png";
  if (sig.startsWith("474946383761") || sig.startsWith("474946383961")) return "image/gif";
  if (sig.startsWith("52494646") && sig.endsWith("57454250")) return "image/webp";
  if (sig.startsWith("424d")) return "image/bmp";
  if (sig.startsWith("00000100")) return "image/x-icon";
  if (/^.{8}66747970617669(?:66|73)/.test(sig)) return "image/avif";
  throw new AppError(502, "收到的内容不是支持的图片格式");
}

async function readImage(
  url: string,
  maxBytes: number,
  signal: AbortSignal,
  fetcher: typeof fetch,
) {
  const body = await fetchGalleryBytes(url, maxBytes, signal, fetcher);
  return { body, type: imageType(body) };
}

export function downloadImage(raw: unknown, lifetime: AbortSignal, fetcher = fetch) {
  const url = imageAddress(raw);
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(60000)]);
  return readImage(url, limit, signal, fetcher);
}

export async function streamImage(raw: unknown, lifetime: AbortSignal, fetcher = fetch) {
  const url = imageAddress(raw);
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(60000)]);
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetcher(url, { signal, redirect: "error", credentials: "omit" });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new AppError(502, "图片读取失败 HTTP " + response.status);
    }
    const declared = Number(response.headers.get("content-length"));
    if (declared > limit) {
      await response.body.cancel();
      throw new AppError(413, "图片超过大小限制");
    }
    reader = response.body.getReader();
    const activeReader = reader;
    // 等到足够识别图片签名就立即转发，而非缓冲整张图片。
    const prefix: Uint8Array[] = [];
    let total = 0;
    let ended = false;
    while (total < 12) {
      const { done, value } = await activeReader.read();
      if (done) {
        ended = true;
        break;
      }
      total += value.byteLength;
      if (total > limit) throw new AppError(413, "图片超过大小限制");
      prefix.push(value);
    }
    const type = imageType(Buffer.concat(prefix, total));
    const cancel = () => {
      void activeReader.cancel().catch(() => {});
    };
    const body = Readable.from(
      (async function* () {
        try {
          yield* prefix;
          while (!ended) {
            const { done, value } = await activeReader.read();
            if (done) break;
            total += value.byteLength;
            if (total > limit) throw new AppError(413, "图片超过大小限制");
            yield value;
          }
          if (signal.aborted) throw new AppError(502, "图片读取超时或已取消");
        } finally {
          await activeReader.cancel().catch(() => {});
          activeReader.releaseLock();
        }
      })(),
    );
    body.once("close", cancel);
    return {
      body,
      type,
      length:
        declared > 0 && Number.isSafeInteger(declared) && !response.headers.get("content-encoding")
          ? declared
          : undefined,
    };
  } catch (error) {
    if (reader) {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    if (error instanceof AppError) throw error;
    throw new AppError(502, signal.aborted ? "图片读取超时或已取消" : "图片网络连接失败");
  }
}

export async function downloadThumbnails(raw: unknown, lifetime: AbortSignal, fetcher = fetch) {
  const urls = thumbnailAddresses(raw);
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(25000)]);

  const results = urls.map(() => "");
  const remaining = urls.entries();
  async function worker() {
    for (const [i, url] of remaining) {
      if (signal.aborted) return;
      try {
        const { body, type } = await readImage(url, 512 * 1024, signal, fetcher);
        results[i] = `data:${type};base64,${body.toString("base64")}`;
      } catch {
        // 单张失败不丢弃同一批已完成的图片。
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(5, urls.length) }, worker));
  return results;
}
