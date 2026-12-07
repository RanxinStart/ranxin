import type { AppContext } from "./types";

/**
 * 确保目标 app 已打开、能力已注册后再发请求。
 * app 是异步组件，open 之后需要等它挂载并 provide 能力；轮询最多约 4 秒。
 */
export async function requestAppCapability(
  app: AppContext,
  targetAppId: Parameters<AppContext["open"]>[0],
  name: string,
  payload: unknown,
): Promise<unknown> {
  // 已打开则 open 会聚焦，未打开则新建窗口
  app.open(targetAppId, undefined, "app");
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    try {
      return await app.request(targetAppId, name, payload);
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
  }
  return app.request(targetAppId, name, payload);
}
