import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type RequestContext, type Route, readJsonBody } from "../../router.ts";
import { downloadImage } from "./image.ts";
import { galleryQueries } from "./service.ts";

function checkSource({ req }: RequestContext) {
  if (
    req.headers["x-ranxin-action"] !== "yande" ||
    (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`)
  ) {
    throw new AppError(403, "请从工作台图集查询");
  }
}

export function yandeRoutes(signal: AbortSignal): Route[] {
  const query = galleryQueries(signal);
  let saving = 0;
  return [
    {
      method: "GET",
      segments: ["api", "yande", "posts"],
      async handler(ctx) {
        checkSource(ctx);
        return jsonResult(ctx.head ? [] : await query(ctx.url.searchParams));
      },
    },
    {
      method: "POST",
      segments: ["api", "yande", "image"],
      async handler(ctx) {
        checkSource(ctx);
        const input = await readJsonBody(ctx.req, 8192);
        if (!input || typeof input !== "object" || !("url" in input))
          throw new AppError(400, "缺少图片地址");
        if (saving >= 2) throw new AppError(429, "正在处理其他图片，请稍后重试");
        saving++;
        try {
          const { body, type } = await downloadImage(input.url, signal);
          return {
            status: 200,
            headers: {
              "content-type": type,
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
            },
            body,
          };
        } finally {
          saving--;
        }
      },
    },
  ];
}
