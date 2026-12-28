import { AppError } from "../../error.ts";

// 只接受调用方已经校验的固定站点地址；拒绝重定向、限制解码后的实际响应大小。
export async function fetchGalleryBytes(
  url: string,
  maxBytes: number,
  signal: AbortSignal,
  fetcher = fetch,
): Promise<Buffer> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetcher(url, { signal, redirect: "error", credentials: "omit" });
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new AppError(502, "图集请求失败 HTTP " + response.status);
    }
    const declared = Number(response.headers.get("content-length"));
    if (declared > maxBytes) {
      await response.body.cancel();
      throw new AppError(413, "图集响应超过大小限制");
    }
    reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw new AppError(413, "图集响应超过大小限制");
      chunks.push(value);
    }
    return Buffer.concat(chunks, total);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      signal.aborted ? "图集请求超时或已取消" : "图集网络连接失败，请检查本机网络或代理规则",
    );
  } finally {
    if (reader) {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
}
