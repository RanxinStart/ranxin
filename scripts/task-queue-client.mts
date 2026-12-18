import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { DESKTOP_PORT } from "../workbench/shared/ports.ts";

export function queueIdentity(root: string) {
  const path = resolve(root);
  return createHash("sha256").update(process.platform === "win32" ? path.toLowerCase() : path).digest("hex");
}

export class RemoteQueueError extends Error {
  constructor(message: string, readonly conflict: boolean) { super(message); }
}

export async function remoteQueue(root: string, args: string[]) {
  const configured = process.env.WORKBENCH_PORT ?? String(DESKTOP_PORT);
  const port = Number(configured);
  if (!/^\d{1,5}$/.test(configured) || port < 1 || port > 65535)
    throw new Error("WORKBENCH_PORT 无效，请指定本机工作台端口");
  const waiting = args[0] === "claim" && args[3] === "--wait";
  let response: Response;
  try {
    response = await fetch("http://127.0.0.1:" + port + "/api/baselines/queue-command", {
      method: "POST", redirect: "error",
      headers: {
        "content-type": "application/json",
        "x-ranxin-action": "task-queue-command",
        "x-ranxin-queue": queueIdentity(root),
      },
      body: JSON.stringify({ args }),
      signal: waiting ? undefined : AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("未收到工作台任务接口响应。先确认工作台及端口，再查询任务状态；不会回退为直接写日志。");
  }
  const result = await response.json() as { result?: unknown; error?: string; conflict?: boolean };
  if (!response.ok) {
    if (response.status === 404) throw new Error("当前工作台后端尚未加载新队列接口，请退出并重开工作台");
    throw new RemoteQueueError(result.error ?? "工作台任务操作失败", result.conflict === true);
  }
  return result.result;
}
