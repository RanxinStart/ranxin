import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type RequestContext, type Route, readJsonBody } from "../../router.ts";
import { downloadImage, downloadThumbnails, streamImage } from "./image.ts";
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
  let batches = 0;
  let previews = 0;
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
      segments: ["api", "yande", "thumbnails"],
      async handler(ctx) {
        checkSource(ctx);
        const urls = await readJsonBody(ctx.req, 8192);
        if (batches >= 2) throw new AppError(429, "正在重试其他缩略图，请稍后再试");
        batches++;
        try {
          return jsonResult(await downloadThumbnails(urls, signal));
        } finally {
          batches--;
        }
      },
    },
    {
      method: "GET",
      segments: ["api", "yande", "preview"],
      async handler(ctx) {
        // 原生 img 无法设置自定义请求头，只允许可信同源页面的图片请求。
        const headers = ctx.req.headers;
        if (
          ctx.head ||
          headers["sec-fetch-site"] !== "same-origin" ||
          headers["sec-fetch-dest"] !== "image" ||
          (headers.origin && headers.origin !== "http://" + headers.host)
        )
          throw new AppError(403, "请从工作台图集查看图片");
        if (previews >= 4) throw new AppError(429, "正在加载其他图片，请稍后重试");
        previews++;
        const connection = new AbortController();
        const disconnect = () => connection.abort();
        ctx.req.socket.once("close", disconnect);
        if (ctx.req.socket.destroyed) disconnect();
        const release = () => {
          ctx.req.socket.off("close", disconnect);
          previews--;
        };
        try {
          const { body, type, length } = await streamImage(
            ctx.url.searchParams.get("url"),
            AbortSignal.any([signal, connection.signal]),
          );
          body.once("close", release);
          return {
            status: 200,
            headers: {
              "content-type": type,
              "cache-control": "no-store",
              "x-content-type-options": "nosniff",
              "cross-origin-resource-policy": "same-origin",
              ...(length ? { "content-length": String(length) } : {}),
            },
            body,
          };
        } catch (error) {
          release();
          throw error;
        }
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
