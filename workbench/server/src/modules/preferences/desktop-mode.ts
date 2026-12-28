import { isDesktopMode } from "../../../../shared/desktop-mode-types.ts";
import { desktopMode } from "../../../../shared/desktop-profile.ts";
import type { WorkbenchConfig } from "../../config.ts";
import { requestPort } from "../../desktop/port.ts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type Route, type RouteHandler, readJsonBody } from "../../router.ts";

export function desktopModeRoutes(config: WorkbenchConfig): Route[] {
  const launch = config.desktopLaunch;
  if (!launch || config.host !== "127.0.0.1") return [];
  const handler: RouteHandler = async ({ req, method }) => {
    const headers = req.headers;
    const host = `127.0.0.1:${requestPort(req)}`;
    const writing = method === "PATCH";
    if (
      headers.host !== host ||
      headers["x-ranxin-preferences"] !== "1" ||
      headers["sec-fetch-site"] !== "same-origin" ||
      headers["sec-fetch-dest"] !== "empty" ||
      ((writing || headers.origin !== undefined) && headers.origin !== `http://${host}`)
    ) {
      throw new AppError(403, "仅接受工作台同源请求");
    }
    let selected: unknown;
    if (writing) {
      if (headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json")
        throw new AppError(415, "需要 application/json 请求体");
      const body = await readJsonBody(req, 512);
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !("mode" in body) ||
        !isDesktopMode(body.mode)
      )
        throw new AppError(400, "仅允许选择 built 或 live，不接受路径或其他配置");
      selected = body.mode;
    }
    try {
      return jsonResult({
        running: launch.mode,
        selected: desktopMode(
          launch.base,
          config.root,
          isDesktopMode(selected) ? selected : undefined,
        ),
      });
    } catch (error) {
      throw new AppError(409, error instanceof Error ? error.message : "无法读写运行模式");
    }
  };
  return ["GET", "PATCH"].map((method) => ({
    method,
    segments: ["api", "desktop", "mode"],
    handler,
  }));
}
