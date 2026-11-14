import type { IncomingMessage } from "node:http";
import { AppError } from "./error.ts";
import type { HttpResult } from "./http/response.ts";

export interface RequestContext {
  req: IncomingMessage;
  url: URL;
  method: string;
  params: Record<string, string>;
  head: boolean;
}

export type RouteHandler = (ctx: RequestContext) => HttpResult | Promise<HttpResult>;

export interface Route {
  method: string;
  segments: string[];
  handler: RouteHandler;
}

export interface RouteMatch {
  handler: RouteHandler;
  params: Record<string, string>;
}

function decodeSegment(segment: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(segment);
  } catch {
    throw new AppError(400, "路径编码无效");
  }
  if (decoded.includes("/") || decoded.includes("\\") || decoded.includes("\0")) {
    throw new AppError(400, "路径包含非法字符");
  }
  return decoded;
}

export function param(ctx: RequestContext, name: string): string {
  const value = ctx.params[name];
  if (value === undefined) {
    throw new AppError(400, `缺少路径参数 ${name}`);
  }
  return value;
}

export function createRouter(routes: Route[]) {
  return {
    match(method: string, pathname: string): RouteMatch | null {
      const segments = pathname.split("/").filter(Boolean).map(decodeSegment);
      for (const route of routes) {
        if (route.method !== method) continue;
        const params: Record<string, string> = {};
        let matched = true;
        let index = 0;
        for (const pattern of route.segments) {
          if (pattern.startsWith("*")) {
            const rest = segments.slice(index).join("/");
            if (!rest) {
              matched = false;
            } else {
              params[pattern.slice(1)] = rest;
            }
            index = segments.length;
            break;
          }
          const value = segments[index];
          if (value === undefined) {
            matched = false;
            break;
          }
          if (pattern.startsWith(":")) {
            params[pattern.slice(1)] = value;
          } else if (pattern !== value) {
            matched = false;
          }
          index += 1;
        }
        if (matched && index === segments.length) {
          return { handler: route.handler, params };
        }
      }
      return null;
    },
  };
}

export async function readJsonBody(req: IncomingMessage, limit = 64 * 1024): Promise<unknown> {
  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    throw new AppError(415, "记录快照需要 application/json 请求体");
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) {
      throw new AppError(413, "请求体过大");
    }
    chunks.push(buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new AppError(400, "请求体不是有效 JSON");
  }
}

export function assertLocalOrigin(req: IncomingMessage): void {
  const origin = req.headers.origin;
  if (!origin) return;
  if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin)) {
    throw new AppError(403, "仅接受本机页面发起的写操作");
  }
}
