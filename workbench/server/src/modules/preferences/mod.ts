import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type Route, type RouteHandler, readJsonBody } from "../../router.ts";
import { desktopPreferences, preferenceLimit } from "./service.ts";

export function preferenceRoutes(config: WorkbenchConfig): Route[] {
  const base = config.desktopProfileBase;
  if (!base || config.host !== "127.0.0.1") return [];
  const segments = ["api", "desktop", "preferences"];
  const handler: RouteHandler = async ({ req, method }) => {
    const headers = req.headers;
    const host = `127.0.0.1:${requestPort(req)}`;
    const writing = method === "PATCH";
    // 自定义头拒绝普通跨站请求；不开放 CORS，不把此头当身份凭证。
    if (
      headers.host !== host ||
      headers["x-ranxin-preferences"] !== "1" ||
      headers["sec-fetch-site"] !== "same-origin" ||
      headers["sec-fetch-dest"] !== "empty" ||
      ((writing || headers.origin !== undefined) && headers.origin !== `http://${host}`)
    ) {
      throw new AppError(403, "仅接受工作台同源请求");
    }
    if (
      writing &&
      headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json"
    ) {
      throw new AppError(415, "保存偏好需要 application/json 请求体");
    }
    const patch = writing ? await readJsonBody(req, preferenceLimit) : undefined;
    return jsonResult({ preferences: desktopPreferences(base, patch) });
  };
  return ["GET", "PATCH"].map((method) => ({ method, segments, handler }));
}
