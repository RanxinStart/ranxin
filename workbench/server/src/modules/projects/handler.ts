import { DEV_API_PORT, DEV_UI_PORT } from "../../../../shared/ports.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, param, type RequestContext, readJsonBody } from "../../router.ts";
import { changeProjectStatus, deleteArchivedProjects } from "./mutations.ts";
import type { RecycleFile } from "./recycle.ts";
import { applyArtifactRemoval, previewArtifactRemoval } from "./resource-removal.ts";
import { getProjectDetail, listProjectSummaries } from "./service.ts";

export function listProjectsHandler(config: WorkbenchConfig) {
  return () => jsonResult({ projects: listProjectSummaries(config.root) });
}

export function getProjectHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) =>
    jsonResult({ project: getProjectDetail(config.root, param(ctx, "id")) });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function updateProjectStatusHandler(config: WorkbenchConfig) {
  return async (ctx: RequestContext) => {
    assertLocalOrigin(ctx.req);
    const body = await readJsonBody(ctx.req);
    if (!isObject(body) || typeof body.status !== "string") {
      throw new AppError(400, "状态必须是文本");
    }
    const change = await changeProjectStatus(config.root, param(ctx, "id"), body.status);
    return jsonResult({ change });
  };
}

export function deleteArchivedProjectsHandler(config: WorkbenchConfig) {
  return async (ctx: RequestContext) => {
    assertLocalOrigin(ctx.req);
    const body = await readJsonBody(ctx.req);
    if (!isObject(body) || !Array.isArray(body.ids)) {
      throw new AppError(400, "项目 ID 列表无效");
    }
    const result = await deleteArchivedProjects(config.root, body.ids as string[]);
    return jsonResult({ result });
  };
}

export function artifactRemovalHandler(
  config: WorkbenchConfig,
  apply: boolean,
  recycle?: RecycleFile,
) {
  return async (ctx: RequestContext) => {
    const { origin, host } = ctx.req.headers;
    const port = requestPort(ctx.req);
    const allowedPorts = port === DEV_API_PORT ? [port, DEV_UI_PORT] : [port];
    if (
      !host ||
      !allowedPorts.some(
        (value) => host === "127.0.0.1:" + value || host === "localhost:" + value,
      ) ||
      origin !== "http://" + host ||
      ctx.req.headers["sec-fetch-site"] !== "same-origin" ||
      ctx.req.headers["x-ranxin-action"] !== "creative-resource-removal"
    ) {
      throw new AppError(403, "仅允许本机工作台页面管理创作资源");
    }
    const body = await readJsonBody(ctx.req, 1024);
    if (
      !isObject(body) ||
      (body.mode !== "missing" && body.mode !== "recycle") ||
      Object.keys(body).length !== (apply ? 2 : 1) ||
      (apply && (typeof body.revision !== "string" || !/^[a-f0-9]{64}$/.test(body.revision)))
    ) {
      throw new AppError(400, "无效的资源操作");
    }
    const id = param(ctx, "id");
    const artifact = param(ctx, "artifactId");
    const result = apply
      ? await applyArtifactRemoval(
          config.root,
          id,
          artifact,
          body.mode,
          body.revision as string,
          recycle,
        )
      : await previewArtifactRemoval(config.root, id, artifact, body.mode);
    return jsonResult({ result });
  };
}
