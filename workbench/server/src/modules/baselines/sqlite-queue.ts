import { Readable } from "node:stream";
import { runTask, TaskPathConflict } from "../../../../../scripts/task-queue.mts";
import { queueIdentity } from "../../../../../scripts/task-queue-client.mts";
import { hasTaskSqlite, subscribeTaskEvents } from "../../../../../scripts/task-store.mts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import { type Route, readJsonBody } from "../../router.ts";

export function sqliteQueueRoutes(root: string): Route[] {
  const expected = queueIdentity(root);
  return [
    {
      method: "POST",
      segments: ["api", "baselines", "queue-command"],
      async handler({ req }) {
        const headers = req.headers;
        // 浏览器不能调用 CLI 写接口；本机 CLI 还须匹配仓库，不能误领同机其他仓库的任务。
        if (
          headers.origin !== undefined ||
          headers["sec-fetch-site"] !== undefined ||
          headers["x-ranxin-action"] !== "task-queue-command" ||
          headers["x-ranxin-queue"] !== expected
        )
          throw new AppError(403, "只接受与此工作台仓库匹配的本机任务命令");
        if (!hasTaskSqlite(root)) throw new AppError(409, "本机队列尚未启用 SQLite");
        const body = await readJsonBody(req, 28 * 1024);
        const args = (body as { args?: unknown } | null)?.args;
        if (
          !Array.isArray(args) ||
          args.length > 42 ||
          args.some((arg) => typeof arg !== "string" || arg.length > 5000)
        )
          throw new AppError(400, "任务参数无效");
        const abort = new AbortController();
        const disconnect = () => abort.abort();
        req.socket.once("close", disconnect);
        if (req.socket.destroyed) abort.abort();
        try {
          const result = await runTask(root, args, undefined, abort.signal);
          return jsonResult({ result });
        } catch (error) {
          const conflict = error instanceof TaskPathConflict;
          return jsonResult(
            {
              error: error instanceof Error ? error.message : "任务操作失败",
              conflict,
            },
            conflict ? 409 : 400,
          );
        } finally {
          req.socket.off("close", disconnect);
        }
      },
    },
    {
      method: "GET",
      segments: ["api", "baselines", "activity-events"],
      handler({ req, head }) {
        if (!hasTaskSqlite(root)) throw new AppError(404, "任务通知尚未启用");
        if (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin")
          throw new AppError(403, "仅工作台页面可订阅任务更新");
        const headers = {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-store",
          "x-content-type-options": "nosniff",
          "referrer-policy": "no-referrer",
        };
        if (head) return { status: 200, headers };
        const body = new Readable({ read() {} });
        const announce = () => {
          if (!body.destroyed && body.readableLength < 4096)
            body.push("event: queue\ndata: changed\n\n");
        };
        const unwatch = subscribeTaskEvents(root, announce);
        const heartbeat = setInterval(() => {
          if (!body.destroyed && body.readableLength < 4096) body.push(": heartbeat\n\n");
        }, 20_000);
        heartbeat.unref();
        body.once("close", () => {
          clearInterval(heartbeat);
          unwatch();
        });
        announce();
        return { status: 200, headers, body };
      },
    },
  ];
}
