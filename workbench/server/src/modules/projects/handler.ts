import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, param, type RequestContext, readJsonBody } from "../../router.ts";
import { changeProjectStatus, deleteArchivedProjects } from "./mutations.ts";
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
