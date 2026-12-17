import { expect, test } from "bun:test";
import { createSwitchProbe, parseSwitchProbe } from "../src/lib/switchProbe";

test("renders separate outcomes while preserving older stage-only displays", () => {
  expect(parseSwitchProbe("focus-rejected|old-invalid")).toEqual({
    stage: "回调已到达，前台不是工作台",
    registration: "已重装，原钩子先前失效",
  });
  expect(parseSwitchProbe("worker-rejected|install-failed")).toEqual({
    stage: "回调线程已不是当前登记线程",
    registration: "安装新钩子失败",
  });
  expect(parseSwitchProbe("dispatched")).toEqual({
    stage: "切换事件已发送",
    registration: undefined,
  });
  expect(parseSwitchProbe("waiting|future-registration").registration).toBeUndefined();
  expect(parseSwitchProbe("future-stage|old-valid").registration).toBe("已重装，原钩子先前有效");
  expect(parseSwitchProbe(null)).toEqual({});
});

test("arms once per explicit open, keeps legacy polling read-only, and stops when closed", async () => {
  const calls: Array<{ active?: boolean; details: true }> = [];
  let shown: ReturnType<typeof parseSwitchProbe> = {};
  const probe = createSwitchProbe(
    async (args) => {
      calls.push(args);
      return args.active ? "waiting" : "dispatched";
    },
    (status) => {
      shown = status;
    },
  );
  await probe.poll();
  await probe.setActive(true);
  await probe.setActive(true);
  expect(shown).toEqual(parseSwitchProbe("waiting"));
  await probe.poll();
  expect(shown).toEqual(parseSwitchProbe("dispatched"));
  await probe.setActive(false);
  await probe.poll();
  expect(shown).toEqual({});
  expect(calls).toEqual([
    { active: true, details: true },
    { details: true },
    { active: false, details: true },
  ]);
});

test("older executable without the command stays usable and does not keep invoking it", async () => {
  let calls = 0;
  let shown: ReturnType<typeof parseSwitchProbe> = {};
  const probe = createSwitchProbe(
    async () => {
      ++calls;
      throw new Error("unknown command");
    },
    (status) => {
      shown = status;
    },
  );
  await probe.setActive(true);
  await probe.poll();
  await probe.poll();
  expect(calls).toBe(1);
  expect(shown).toEqual({});
  await probe.setActive(false);
  await probe.poll();
  expect(calls).toBe(2);
});

test("stale read/arm/close promises never clobber a newer diagnostic or spawn overlapping polls", async () => {
  const slowArm = Promise.withResolvers<string>();
  const staleRead = Promise.withResolvers<string>();
  const slowClose = Promise.withResolvers<string>();
  let opens = 0;
  let reads = 0;
  let shown: ReturnType<typeof parseSwitchProbe> = {};
  const probe = createSwitchProbe(
    async ({ active }) => {
      if (active === false) return slowClose.promise;
      if (active) {
        ++opens;
        return opens === 1 ? slowArm.promise : "waiting|fresh";
      }
      ++reads;
      return reads === 1 ? staleRead.promise : "alt-seen|fresh";
    },
    (status) => {
      shown = status;
    },
  );
  const first = probe.setActive(true);
  await probe.poll();
  expect(reads).toBe(0);
  const closed = probe.setActive(false);
  await probe.setActive(true);
  const old = probe.poll();
  await probe.poll();
  expect(reads).toBe(1);
  const closedAgain = probe.setActive(false);
  await probe.setActive(true);
  staleRead.resolve("dispatched|install-failed");
  slowArm.resolve("focus-rejected|old-invalid");
  slowClose.resolve("idle|not-requested");
  await Promise.all([first, closed, old, closedAgain]);
  expect(shown).toEqual(parseSwitchProbe("waiting|fresh"));
  await probe.poll();
  expect(reads).toBe(2);
  expect(shown).toEqual(parseSwitchProbe("alt-seen|fresh"));
});
