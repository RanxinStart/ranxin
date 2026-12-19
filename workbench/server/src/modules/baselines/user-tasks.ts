import {
  addUserTask,
  readUserTaskInput,
  setUserTaskOrder,
  UserTaskError,
} from "../../../../../scripts/task-queue.mts";
import { AppError } from "../../error.ts";
import { jsonResult } from "../../http/response.ts";
import {
  assertLocalOrigin,
  param,
  type RequestContext,
  type Route,
  readJsonBody,
} from "../../router.ts";

function sameWorkbench(ctx: RequestContext) {
  const { origin, host } = ctx.req.headers;
  assertLocalOrigin(ctx.req);
  const site = ctx.req.headers["sec-fetch-site"];
  if (
    !host ||
    !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host) ||
    ctx.req.headers["x-ranxin-action"] !== "user-task" ||
    (site !== undefined && site !== "same-origin") ||
    (origin !== undefined && origin !== "http://" + host) ||
    ((ctx.method === "POST" || ctx.method === "PUT") && !origin)
  )
    throw new AppError(403, "仅允许工作台本机页面访问用户任务");
}

async function queue<T>(action: () => Promise<T>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof UserTaskError) throw new AppError(error.status, error.message);
    throw new AppError(503, "本机任务队列暂不可用，请重试");
  }
}

export function userTaskRoutes(root: string): Route[] {
  const segments = ["api", "baselines", "user-tasks"];
  return [
    {
      method: "POST",
      segments,
      async handler(ctx) {
        sameWorkbench(ctx);
        const body = await readJsonBody(ctx.req, 24 * 1024);
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).some((key) => !["id", "title", "input"].includes(key))
        ) {
          throw new AppError(400, "只接受任务标识、标题和输入");
        }
        const { id, title, input } = body as Record<string, unknown>;
        return jsonResult(await queue(() => addUserTask(root, id, title, input)), 201);
      },
    },
    {
      method: "PUT",
      segments: [...segments, "order"],
      async handler(ctx) {
        sameWorkbench(ctx);
        const body = await readJsonBody(ctx.req, 24 * 1024);
        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          Object.keys(body).some((key) => key !== "order")
        ) {
          throw new AppError(400, "只接受待分配任务的顺序");
        }
        const { order } = body as Record<string, unknown>;
        return jsonResult(await queue(() => setUserTaskOrder(root, order)));
      },
    },
    {
      method: "GET",
      segments: [...segments, ":id"],
      async handler(ctx) {
        sameWorkbench(ctx);
        return jsonResult(await queue(() => readUserTaskInput(root, param(ctx, "id"))));
      },
    },
  ];
}
