export type RestartService = {
  id: string;
  name: string;
  instance: string;
  kind: "development" | "model";
  root?: string;
};

export type RestartBlockers = { services: RestartService[]; legacyModels: string[] };

export class RestartBlocked extends Error {}
export class RefreshCancelled extends Error {}

type Recovery = {
  restart: () => Promise<void>;
  read: () => Promise<RestartBlockers>;
  confirm: (blockers: RestartBlockers) => Promise<boolean>;
  stop: (services: RestartService[]) => Promise<void>;
  progress: (message: string) => void;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
};

const key = (service: RestartService) =>
  JSON.stringify([service.kind, service.id, service.instance]);

// 只关闭已经展示并确认的本机托管实例，不能按端口查杀或顺带停止脚本。
export async function restartWithServiceRecovery(deps: Recovery) {
  try {
    await deps.restart();
    return;
  } catch (error) {
    if (!(error instanceof RestartBlocked)) throw error;
  }
  const blockers = await deps.read();
  if (!(await deps.confirm(blockers))) throw new RefreshCancelled();
  if (!blockers.services.length) throw new RefreshCancelled();
  const approved = new Set(blockers.services.map(key));
  const check = (state: RestartBlockers) => {
    if (state.services.some((service) => !approved.has(key(service))) || state.legacyModels.length)
      throw Error("托管服务列表已变化，请重新刷新并确认。");
    return state.services;
  };
  const remaining = check(await deps.read());
  deps.progress("正在关闭已确认的托管服务…");
  if (remaining.length) await deps.stop(remaining);
  const deadline = deps.now() + 20000;
  while (check(await deps.read()).length) {
    if (deps.now() >= deadline) throw Error("托管服务尚未完全退出，请稍后重试。");
    await deps.sleep(300);
  }
  deps.progress("服务已关闭，正在更新后端…");
  // 切换入口仍须检查所有脚本、传输及写入活动，不跳过原有保护。
  await deps.restart();
}
