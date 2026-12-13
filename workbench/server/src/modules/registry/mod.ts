import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";
import { readRegistry, writeRegistry } from "./service.ts";

export function registryRoutes({ repositoryRoot: root }: WorkbenchConfig): Route[] {
  const segments = ["api", "registry"];
  return [
    { method: "GET", segments, handler: () => jsonResult(readRegistry(root)) },
    {
      method: "POST",
      segments,
      handler: async ({ req }) => {
        assertLocalOrigin(req);
        if (
          !req.headers.origin ||
          req.headers.origin !== "http://" + req.headers.host ||
          req.headers["x-ranxin-action"] !== "registry"
        )
          throw new AppError(403, "请从本机工作台保存项目");
        const body = await readJsonBody(req, 32768);
        return jsonResult(writeRegistry(root, body));
      },
    },
  ];
}
