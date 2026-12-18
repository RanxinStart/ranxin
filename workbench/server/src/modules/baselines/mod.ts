import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import type { Route } from "../../router.ts";
import { activity } from "./activity.ts";
import { coordinationRoutes } from "./coordination.ts";
import { compare, list } from "./service.ts";
import { sqliteQueueRoutes } from "./sqlite-queue.ts";
import { userTaskRoutes } from "./user-tasks.ts";

export function baselineRoutes({ repositoryRoot: root }: WorkbenchConfig): Route[] {
  let pending: Promise<unknown> | undefined;
  return [
    ...coordinationRoutes(root),
    ...userTaskRoutes(root),
    ...sqliteQueueRoutes(root),
    {
      method: "GET",
      segments: ["api", "baselines", "activity"],
      handler: async () => {
        try {
          return jsonResult(await activity(root));
        } catch {
          throw new AppError(503, "无法读取任务或检查记录，请检查本地队列和结果文件后刷新。");
        }
      },
    },
    {
      method: "GET",
      segments: ["api", "baselines"],
      handler: async ({ url }) => {
        const base = url.searchParams.get("base");
        try {
          if (base === null) return jsonResult(await list(root));
          if (pending) throw new AppError(429, "正在比较基线，请稍后重试");
          pending = compare(root, base, url.searchParams.get("target") ?? "");
          try {
            return jsonResult(await pending);
          } finally {
            pending = undefined;
          }
        } catch (e) {
          if (e instanceof AppError) throw e;
          throw new AppError(503, "无法读取基线，请检查快照与本地 Git 状态");
        }
      },
    },
  ];
}
