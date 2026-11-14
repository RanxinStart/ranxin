import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { fileResult, jsonResult } from "../../http/response.ts";
import { param, type RequestContext, readJsonBody } from "../../router.ts";
import { type RevealFile, resolveRegisteredFile, revealArtifact } from "./service.ts";

export function revealHandler(config: WorkbenchConfig, reveal: RevealFile) {
  return async (ctx: RequestContext) => {
    const host = ctx.req.headers.host ?? "";
    const origin = ctx.req.headers.origin ?? "";
    const address = ctx.req.socket.localPort;
    const allowedHosts = [
      `127.0.0.1:${address}`,
      `localhost:${address}`,
      "127.0.0.1:4311",
      "localhost:4311",
    ];
    if (
      !allowedHosts.includes(host) ||
      origin !== `http://${host}` ||
      ctx.req.headers["sec-fetch-site"] === "cross-site"
    ) {
      throw new AppError(403, "仅允许本机工作台页面打开文件位置");
    }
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

export function fileHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) => {
    const { file, contentType, headers } = resolveRegisteredFile(
      config.root,
      param(ctx, "id"),
      param(ctx, "path"),
    );
    return fileResult(file, contentType, headers);
  };
}
