import { createReadStream } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Readable } from "node:stream";

export interface HttpResult {
  status: number;
  headers: Record<string, string>;
  body?: string | Buffer | Readable;
}

const BASE_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
};

export function jsonResult(data: unknown, status = 200): HttpResult {
  return {
    status,
    headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(data),
  };
}

export function textResult(
  text: string,
  status = 200,
  headers: Record<string, string> = {},
): HttpResult {
  return {
    status,
    headers: { ...BASE_HEADERS, "content-type": "text/plain; charset=utf-8", ...headers },
    body: text,
  };
}

export function fileResult(
  filePath: string,
  contentType: string,
  headers: Record<string, string> = {},
): HttpResult {
  return {
    status: 200,
    headers: {
      "x-content-type-options": "nosniff",
      "cache-control": "no-cache",
      "content-type": contentType,
      ...headers,
    },
    body: createReadStream(filePath),
  };
}

export function videoResult(
  path: string,
  size: number,
  fileHeaders: Record<string, string>,
  range: string | undefined,
  head: boolean,
): HttpResult {
  const headers: Record<string, string> = {
    ...BASE_HEADERS,
    ...fileHeaders,
    "content-type": "video/mp4",
    "accept-ranges": "bytes",
    "content-length": String(size),
  };
  // 媒体拖动使用单段范围；不支持的范围格式按普通 GET 处理。
  const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match || (!match[1] && !match[2])) {
    return { status: 200, headers, body: head ? undefined : createReadStream(path) };
  }
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start >= size || start > end) {
    return {
      status: 416,
      headers: { ...headers, "content-range": `bytes */${size}`, "content-length": "0" },
    };
  }
  return {
    status: 206,
    headers: {
      ...headers,
      "content-range": `bytes ${start}-${end}/${size}`,
      "content-length": String(end - start + 1),
    },
    body: createReadStream(path, { start, end }),
  };
}

export function sendResult(req: IncomingMessage, res: ServerResponse, result: HttpResult): void {
  const head = req.method === "HEAD";
  res.writeHead(result.status, result.headers);
  const { body } = result;
  if (head || body === undefined) {
    if (body && typeof body !== "string" && !Buffer.isBuffer(body)) {
      body.destroy();
    }
    res.end();
    return;
  }
  if (typeof body === "string" || Buffer.isBuffer(body)) {
    res.end(body);
    return;
  }
  body.on("error", () => res.destroy());
  res.once("close", () => body.destroy());
  body.pipe(res);
}
