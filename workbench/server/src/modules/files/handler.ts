import { DEV_API_PORT, DEV_UI_PORT } from "../../../../shared/ports.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { fileResult, jsonResult, textResult, videoResult } from "../../http/response.ts";
import { param, type RequestContext, readJsonBody } from "../../router.ts";
import {
  type RevealFile,
  resolveRegisteredFile,
  revealArtifact,
  revealProjectDirectory,
} from "./service.ts";

function assertTrustedReveal(ctx: RequestContext) {
  const host = ctx.req.headers.host ?? "";
  const origin = ctx.req.headers.origin ?? "";
  const address = requestPort(ctx.req);
  const allowedHosts = [`127.0.0.1:${address}`, `localhost:${address}`];
  if (address === DEV_API_PORT) {
    allowedHosts.push(`127.0.0.1:${DEV_UI_PORT}`, `localhost:${DEV_UI_PORT}`);
  }
  if (
    !allowedHosts.includes(host) ||
    origin !== `http://${host}` ||
    ctx.req.headers["sec-fetch-site"] === "cross-site"
  ) {
    throw new AppError(403, "仅允许本机工作台页面打开文件位置");
  }
}

export function revealHandler(config: WorkbenchConfig, reveal: RevealFile) {
  return async (ctx: RequestContext) => {
    assertTrustedReveal(ctx);
    const body = await readJsonBody(ctx.req);
    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 0
    ) {
      throw new AppError(400, "请求体必须为空对象");
    }
    await revealArtifact(config.root, param(ctx, "id"), param(ctx, "artifactId"), reveal);
    return jsonResult({ requested: true });
  };
}

export function revealDirectoryHandler(config: WorkbenchConfig, reveal: RevealFile) {
  return async (ctx: RequestContext) => {
    assertTrustedReveal(ctx);
    const body = await readJsonBody(ctx.req);
    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !("artifactIds" in body) ||
      !Array.isArray(body.artifactIds) ||
      !body.artifactIds.every((id: unknown) => typeof id === "string" && id.length > 0)
    ) {
      throw new AppError(400, "请求必须提供登记资源 ID 列表");
    }
    await revealProjectDirectory(config.root, param(ctx, "id"), body.artifactIds, reveal);
    return jsonResult({ requested: true });
  };
}

export function fileHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) => {
    const project = param(ctx, "id");
    const { file, contentType, headers, size } = resolveRegisteredFile(
      config.root,
      project,
      param(ctx, "path"),
    );
    const destination = ctx.req.headers["sec-fetch-dest"];
    // 刷新或丢失查询参数的 iframe 也使用同一份预览策略。
    if (
      (ctx.url.search === "?preview=desktop" ||
        destination === "iframe" ||
        destination === "frame") &&
      contentType.startsWith("text/html;")
    ) {
      // Fixed loopback host + the actual listener port; never trust the Host header.
      const origin = previewOrigin(ctx);
      headers["content-security-policy"] = [
        "sandbox allow-scripts",
        "default-src 'none'",
        "script-src 'unsafe-inline' http: https: blob: data:",
        "style-src 'unsafe-inline' http: https: data:",
        "img-src http: https: data: blob:",
        "font-src http: https: data: blob:",
        "media-src http: https: data: blob:",
        "worker-src http: https: blob:",
        "frame-src http: https: blob: data:",
        "connect-src http: https: ws: wss: blob: data:",
        "form-action 'none'",
        "base-uri 'none'",
        `frame-ancestors ${origin}`,
      ].join("; ");
      headers["referrer-policy"] = "no-referrer";
      headers["cache-control"] = "no-store";
    }
    if (contentType === "video/mp4") {
      const range = ctx.head || ctx.req.headers["if-range"] ? undefined : ctx.req.headers.range;
      return videoResult(file, size, headers, range, ctx.head);
    }
    return fileResult(file, contentType, headers);
  };
}

function previewOrigin(ctx: RequestContext) {
  const port = requestPort(ctx.req);
  if (!port) throw new AppError(400, "本机预览端口不可用");
  return `http://127.0.0.1:${port}`;
}

export function desktopPreviewHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) => {
    const project = param(ctx, "id");
    const path = param(ctx, "path");
    const { contentType } = resolveRegisteredFile(config.root, project, path);
    if (!contentType.startsWith("text/html;")) throw new AppError(404, "仅预览已登记的 HTML");
    const origin = previewOrigin(ctx);
    const resource = `/files/projects/${encodeURIComponent(project)}/${path.split("/").map(encodeURIComponent).join("/")}`;
    const frame = new URL(resource, origin);
    frame.search = "preview=desktop";
    const src = frame.href
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
    return textResult(
      `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>HTML 预览</title><style>html,body,iframe{width:100%;height:100%;margin:0;border:0;display:block}</style><iframe title="HTML 产物" sandbox="allow-scripts" referrerpolicy="no-referrer" src="${src}"></iframe></html>`,
      200,
      {
        "content-type": "text/html; charset=utf-8",
        "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; frame-src ${origin}${resource}; frame-ancestors 'none'; form-action 'none'; base-uri 'none'`,
      },
    );
  };
}
