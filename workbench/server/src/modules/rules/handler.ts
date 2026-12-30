import type { WorkbenchConfig } from "../../config.ts";
import { jsonResult } from "../../http/response.ts";
import { param, type RequestContext } from "../../router.ts";
import { getRuleCatalog, getRuleDocument } from "./service.ts";

export function getRuleCatalogHandler(config: WorkbenchConfig) {
  return () => jsonResult(getRuleCatalog(config.repositoryRoot, config.rulesRoot));
}

export function getRuleDocumentHandler(config: WorkbenchConfig) {
  return (ctx: RequestContext) =>
    jsonResult(
      getRuleDocument(
        config.repositoryRoot,
        config.rulesRoot,
        param(ctx, "id"),
        ctx.url.searchParams.get("version") ?? undefined,
      ),
    );
}
