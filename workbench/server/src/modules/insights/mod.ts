import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import type { Route } from "../../router.ts";
import { compare } from "./compare.ts";
import { analyze, source } from "./service.ts";

export { analyze };

async function result(read: () => Promise<unknown>) {
  try {
    return jsonResult(await read());
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, "静态分析暂不可用，请检查仓库及 Git 状态");
  }
}
export function insightsRoutes({ repositoryRoot }: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "insights", "compare"],
      handler: ({ url }) =>
        result(() =>
          compare(
            repositoryRoot,
            url.searchParams.get("base") ?? "",
            url.searchParams.get("head") ?? "",
          ),
        ),
    },
    {
      method: "GET",
      segments: ["api", "insights"],
      handler: () => result(() => analyze(repositoryRoot)),
    },
    {
      method: "GET",
      segments: ["api", "insights", "source"],
      handler: ({ url }) =>
        result(() =>
          source(
            repositoryRoot,
            url.searchParams.get("path") ?? "",
            Number(url.searchParams.get("line") ?? 1),
          ),
        ),
    },
  ];
}
