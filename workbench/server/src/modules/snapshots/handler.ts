import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, param, type RequestContext, readJsonBody } from "../../router.ts";
import { createSnapshot, getSnapshotDetail } from "./service.ts";

export function getSnapshotHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) =>
    jsonResult({
      snapshot: getSnapshotDetail(config.root, param(ctx, "id"), param(ctx, "sid")),
    });
}

export function createSnapshotHandler(config: WorkbenchConfig) {
  return async (ctx: RequestContext) => {
    assertLocalOrigin(ctx.req);
    const body = await readJsonBody(ctx.req);
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      throw new AppError(400, "请求体必须是 JSON 对象");
    }
    const input = body as { title?: unknown; note?: unknown };
    const snapshot = await createSnapshot(config.root, param(ctx, "id"), input);
    return jsonResult({ snapshot }, 201);
  };
}
