import { expect, test } from "bun:test";
import {
  RefreshCancelled,
  RestartBlocked,
  type RestartBlockers,
  restartWithServiceRecovery,
} from "../src/lib/restartServices";

const dev = { id: "tools", name: "工具箱", kind: "development" as const, instance: "owned-1" };
const model = {
  id: "model",
  name: "模型",
  kind: "model" as const,
  instance: "owned-2",
  root: "D:/models",
};
const empty = { services: [], legacyModels: [] };
const busy = { services: [dev, model], legacyModels: [] };

function scenario(
  states: RestartBlockers[],
  approved = true,
  initial: Error | null = new RestartBlocked("busy"),
) {
  const calls: string[] = [];
  let now = 0;
  let first = true;
  const deps = {
    restart: async () => {
      calls.push("restart");
      if (first && initial) {
        first = false;
        throw initial;
      }
    },
    read: async () => {
      calls.push("read");
      return states.shift() ?? empty;
    },
    confirm: async (blockers: RestartBlockers) => {
      calls.push(`confirm:${blockers.services.length}`);
      return approved;
    },
    stop: async (services: RestartBlockers["services"]) => {
      calls.push(`stop:${services.map((s) => s.instance).join(",")}`);
    },
    progress: () => {},
    sleep: async (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
  return { calls, deps };
}

test("正常重启无需确认或查询托管服务", async () => {
  const { calls, deps } = scenario([], true, null);
  await restartWithServiceRecovery(deps);
  expect(calls).toEqual(["restart"]);
});

test("拒绝重启时弹窗取消不会停止或重试任何服务", async () => {
  const { calls, deps } = scenario([busy], false);
  await expect(restartWithServiceRecovery(deps)).rejects.toBeInstanceOf(RefreshCancelled);
  expect(calls).toEqual(["restart", "read", "confirm:2"]);
});

test("确认后只关闭展示过的实例，等待退出才重新请求切换", async () => {
  const { calls, deps } = scenario([busy, busy, { services: [model], legacyModels: [] }, empty]);
  await restartWithServiceRecovery(deps);
  expect(calls).toEqual([
    "restart",
    "read",
    "confirm:2",
    "read",
    "stop:owned-1,owned-2",
    "read",
    "read",
    "restart",
  ]);
});

test("同名替换或新增实例不得随旧确认关闭", async () => {
  const replacement = { services: [{ ...dev, instance: "other" }, model], legacyModels: [] };
  const { calls, deps } = scenario([busy, replacement]);
  await expect(restartWithServiceRecovery(deps)).rejects.toThrow("列表已变化");
  expect(calls).not.toContain("stop:other,owned-2");
  expect(calls.filter((call) => call.startsWith("stop"))).toHaveLength(0);
});

test("其他阻塞无已确认服务时不强制退出，非忙碌错误不触发停止", async () => {
  const one = scenario([empty]);
  await expect(restartWithServiceRecovery(one.deps)).rejects.toBeInstanceOf(RefreshCancelled);
  expect(one.calls).toEqual(["restart", "read", "confirm:0"]);
  const two = scenario([], true, Error("新版后端未就绪"));
  await expect(restartWithServiceRecovery(two.deps)).rejects.toThrow("未就绪");
  expect(two.calls).toEqual(["restart"]);
});

test("新的未授权实例出现时不能重试重启；等待超时也保留当前界面", async () => {
  const one = scenario([
    busy,
    busy,
    { services: [{ ...dev, instance: "other" }], legacyModels: [] },
  ]);
  await expect(restartWithServiceRecovery(one.deps)).rejects.toThrow("列表已变化");
  expect(one.calls.filter((call) => call === "restart")).toHaveLength(1);
  const two = scenario(Array.from({ length: 100 }, () => busy));
  await expect(restartWithServiceRecovery(two.deps)).rejects.toThrow("尚未完全退出");
  expect(two.calls.filter((call) => call === "restart")).toHaveLength(1);
});
