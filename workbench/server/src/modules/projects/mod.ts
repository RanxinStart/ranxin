import type { WorkbenchConfig } from "../../config.ts";
import type { Route } from "../../router.ts";
import {
  artifactRemovalHandler,
  deleteArchivedProjectsHandler,
  getProjectHandler,
  listProjectsHandler,
  updateProjectStatusHandler,
} from "./handler.ts";

import type { RecycleFile } from "./recycle.ts";

export function projectRoutes(config: WorkbenchConfig, recycle?: RecycleFile): Route[] {
  return [
    {
      method: "POST",
      segments: ["api", "projects", ":id", "artifacts", ":artifactId", "removal", "preview"],
      handler: artifactRemovalHandler(config, false),
    },
    {
      method: "POST",
      segments: ["api", "projects", ":id", "artifacts", ":artifactId", "removal"],
      handler: artifactRemovalHandler(config, true, recycle),
    },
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
