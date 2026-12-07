import type { WorkbenchConfig } from "../../config.ts";
import type { Route } from "../../router.ts";
import { getRuleCatalogHandler, getRuleDocumentHandler } from "./handler.ts";

export function ruleRoutes(config: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "rules"],
      handler: getRuleCatalogHandler(config),
    },
    {
      method: "GET",
      segments: ["api", "rules", ":id"],
      handler: getRuleDocumentHandler(config),
    },
  ];
}
