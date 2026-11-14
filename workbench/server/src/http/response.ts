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
  body.pipe(res);
}
