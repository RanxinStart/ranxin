import type { WorkbenchConfig } from "../../config.ts";
import { jsonResult } from "../../http/response.ts";
import { param, type RequestContext } from "../../router.ts";
import { getProjectDetail, listProjectSummaries } from "./service.ts";

export function listProjectsHandler(config: WorkbenchConfig) {
  return () => jsonResult({ projects: listProjectSummaries(config.root) });
}

export function getProjectHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) =>
    jsonResult({ project: getProjectDetail(config.root, param(ctx, "id")) });
}
