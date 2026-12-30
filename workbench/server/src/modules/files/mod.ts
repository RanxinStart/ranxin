import type { WorkbenchConfig } from "../../config.ts";
import type { Route } from "../../router.ts";
import { downloadRoutes } from "./downloads.ts";
import {
  desktopPreviewHandler,
  fileHandler,
  revealDirectoryHandler,
  revealHandler,
} from "./handler.ts";
import { sampleBuildRoute } from "./sample-build.ts";
import { type RevealFile, revealInExplorer } from "./service.ts";

export function fileRoutes(
  config: WorkbenchConfig,
  reveal: RevealFile = revealInExplorer,
): Route[] {
  return [
    sampleBuildRoute(config),
    ...downloadRoutes(config, reveal),
    {
      method: "POST",
      segments: ["api", "projects", ":id", "reveal-directory"],
      handler: revealDirectoryHandler(config, reveal),
    },
    {
      method: "POST",
      segments: ["api", "projects", ":id", "artifacts", ":artifactId", "reveal"],
      handler: revealHandler(config, reveal),
    },
    {
      method: "GET",
      segments: ["files", "projects", ":id", "*path"],
      handler: fileHandler(config),
    },
    {
      method: "GET",
      segments: ["files", "desktop", ":id", "*path"],
      handler: desktopPreviewHandler(config),
    },
  ];
}
