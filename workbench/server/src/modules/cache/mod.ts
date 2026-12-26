import type { IncomingMessage } from "node:http";
import type { WorkbenchConfig } from "../../config.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { assertLocalOrigin, type Route, readJsonBody } from "../../router.ts";
import { cacheOverview, clearServerCache } from "./service.ts";

function assertAccess(req: IncomingMessage, write = false) {
  assertLocalOrigin(req);
  const { origin, host } = req.headers;
  if (
    (origin !== undefined && origin !== `http://${host}`) ||
    (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") ||
    (write && (!origin || req.headers["x-ranxin-action"] !== "cache-clear"))
  ) {
    throw new AppError(403, "仅接受工作台同源请求及指定的清理标识");
  }
}

export function cacheRoutes(config: WorkbenchConfig): Route[] {
  return [
    {
      method: "GET",
      segments: ["api", "cache"],
      async handler({ req }) {
        assertAccess(req);
        return jsonResult(await cacheOverview(config));
      },
    },
    {
      method: "POST",
      segments: ["api", "cache", "clear"],
      async handler({ req }) {
        assertAccess(req, true);
        const body = await readJsonBody(req, 2048);
        if (
          !body ||
          typeof body !== "object" ||
          Object.keys(body).length !== 1 ||
          !("ids" in body) ||
          !Array.isArray(body.ids)
        ) {
          throw new AppError(400, "清理请求只接受 ids 字符串数组");
        }
        return jsonResult(await clearServerCache(config, body.ids));
      },
    },
  ];
}
