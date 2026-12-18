import type { WorkbenchConfig } from "../../config.ts";
import type { Route } from "../../router.ts";
import {
  deleteArchivedProjectsHandler,
  getProjectHandler,
  listProjectsHandler,
  updateProjectStatusHandler,
} from "./handler.ts";

export function projectRoutes(config: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "projects"],
      handler: listProjectsHandler(config),
    },
    {
      method: "POST",
      segments: ["api", "projects", "archive", "delete"],
      handler: deleteArchivedProjectsHandler(config),
    },
    {
      method: "GET",
      segments: ["api", "projects", ":id"],
      handler: getProjectHandler(config),
    },
    {
      method: "POST",
      segments: ["api", "projects", ":id", "status"],
      handler: updateProjectStatusHandler(config),
    },
  ];
}
