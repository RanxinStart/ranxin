import type { WorkbenchConfig } from "../../config.ts";
import type { Route } from "../../router.ts";
import { getProjectHandler, listProjectsHandler } from "./handler.ts";

export function projectRoutes(config: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "projects"],
      handler: listProjectsHandler(config),
    },
    {
      method: "GET",
      segments: ["api", "projects", ":id"],
      handler: getProjectHandler(config),
    },
  ];
}
