import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import type { Route } from "../../router.ts";
import { projectMap } from "./service.ts";

export function mapRoutes(config: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "project-map"],
      handler: async () => {
        try {
          return jsonResult(await projectMap(config.repositoryRoot));
        } catch {
          throw new AppError(503, "无法读取项目地图，请检查 Git 和 projects.json");
        }
      },
    },
  ];
}
