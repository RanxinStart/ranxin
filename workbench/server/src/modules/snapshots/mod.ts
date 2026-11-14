import type { WorkbenchConfig } from "../../config.ts";
import type { Route } from "../../router.ts";
import { createSnapshotHandler, getSnapshotHandler } from "./handler.ts";

export function snapshotRoutes(config: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "projects", ":id", "snapshots", ":sid"],
      handler: getSnapshotHandler(config),
    },
    {
      method: "POST",
      segments: ["api", "projects", ":id", "snapshots"],
      handler: createSnapshotHandler(config),
    },
  ];
}
