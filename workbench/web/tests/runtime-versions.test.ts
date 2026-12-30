import { expect, test } from "bun:test";
import type { RuntimeVersionReport } from "../../shared/runtime-version-types.ts";
import {
  refreshWorkspaceRuntime,
  versionStatus,
  type WorkspaceRefreshDependencies,
} from "../src/lib/runtimeVersions";

const loaded = { source: "a".repeat(64), builtAt: "2026-12-20T10:30:00.000Z" };
const report: RuntimeVersionReport = {
  mode: "desktop",
  frontendBuilt: loaded,
  frontendSource: loaded.source,
  backendRunning: { source: loaded.source, startedAt: loaded.builtAt },
  backendSource: loaded.source,
};

test("版本一致时不提示更新，旧版缺少数据时也不猜测", () => {
  expect(versionStatus(loaded, report)).toMatchObject({
    frontend: "current",
    backend: "current",
    alert: false,
  });
  expect(versionStatus(null, null)).toMatchObject({
    frontend: "unknown",
    backend: "unknown",
    alert: false,
  });
  expect(versionStatus(loaded, { ...report, frontendBuilt: null })).toMatchObject({
    frontend: "unknown",
    alert: true,
    rebuild: true,
  });
});

test("新构建或源码变更时建议刷新", () => {
  expect(versionStatus(loaded, { ...report, frontendSource: "b".repeat(64) })).toMatchObject({
    frontend: "current",
    rebuild: true,
    alert: true,
  });
  expect(
    versionStatus(loaded, {
      ...report,
      frontendBuilt: { ...loaded, builtAt: "2026-12-20T10:31:00.000Z" },
    }),
  ).toMatchObject({ frontend: "refresh", rebuild: false, alert: true });
});

test("后端旧版根据运行方式建议重开桌面或重启工作台 Bun，未知不猜", () => {
  const backendSource = "c".repeat(64);
  expect(versionStatus(loaded, { ...report, backendSource }).backend).toBe("reopen");
  expect(versionStatus(loaded, { ...report, mode: "standalone", backendSource }).backend).toBe(
    "restart-service",
  );
  expect(versionStatus(null, { ...report, mode: "live", frontendBuilt: null }).frontend).toBe(
    "live",
  );
  expect(versionStatus(loaded, { ...report, backendRunning: null }).backend).toBe("unknown");
});

const outdated = { ...report, restartable: true, backendSource: "b".repeat(64) };
const updated = {
  ...outdated,
  backendRunning: { source: outdated.backendSource, startedAt: "2026-12-28T15:30:00.000Z" },
};
function controls(
  reports: (RuntimeVersionReport | null)[],
  extra: Partial<WorkspaceRefreshDependencies> = {},
) {
  const calls: string[] = [];
  return {
    calls,
    deps: {
      readVersion: async () => {
        calls.push("read");
        return reports.shift() ?? null;
      },
      readGateway: async () => {
        calls.push("gateway");
        return null;
      },
      restart: async () => {
        calls.push("restart");
      },
      reload: () => {
        calls.push("reload");
      },
      desktop: true,
      progress: () => {},
      ...extra,
    },
  };
}

test("统一刷新：运行版本一致只刷新，不重启 Bun", async () => {
  const { calls, deps } = controls([{ ...report, restartable: true }]);
  await refreshWorkspaceRuntime(deps);
  expect(calls).toEqual(["read", "reload"]);
});

test("统一刷新：运行源码旧则先安全切换，确认新版后刷新", async () => {
  const { calls, deps } = controls([outdated, updated]);
  await refreshWorkspaceRuntime(deps);
  expect(calls).toEqual(["read", "restart", "read", "reload"]);
});

test("统一刷新：忙碌、切换错误、仍然旧或未知绝不刷新当前页面", async () => {
  for (const reason of ["有脚本正在执行", "新版后端未就绪"]) {
    const { calls, deps } = controls([outdated], {
      restart: async () => {
        throw Error(reason);
      },
    });
    await expect(refreshWorkspaceRuntime(deps)).rejects.toThrow(reason);
    expect(calls).toEqual(["read"]);
  }
  for (const latest of [outdated, null]) {
    const { calls, deps } = controls([outdated, latest]);
    await expect(refreshWorkspaceRuntime(deps)).rejects.toThrow("无法确认");
    expect(calls).toEqual(["read", "restart", "read"]);
  }
});

test("统一刷新：已知工作台入口离线可重启，旧入口或未知不猜", async () => {
  const recovered = controls([null, updated], {
    readGateway: async () => ({ available: false, switching: false }),
  });
  await refreshWorkspaceRuntime(recovered.deps);
  expect(recovered.calls).toEqual(["read", "restart", "read", "reload"]);
  for (const value of [
    null,
    { ...outdated, restartable: false },
    { ...outdated, mode: "standalone" as const, restartable: false },
  ]) {
    const { calls, deps } = controls([value]);
    await expect(refreshWorkspaceRuntime(deps)).rejects.toThrow();
    expect(calls).not.toContain("restart");
    expect(calls).not.toContain("reload");
  }
  const result = controls([null], { desktop: false });
  await refreshWorkspaceRuntime(result.deps);
  expect(result.calls).toEqual(["read", "reload"]);
});

test("构建模式手动刷新仅在源码变化时构建，重新核验后才加载；Live 跳过", async () => {
  const stale = { ...report, restartable: true, frontendSource: "b".repeat(64) };
  const latest = { ...stale, frontendBuilt: { ...loaded, source: stale.frontendSource } };
  const calls: string[] = [];
  const flow = controls([stale, latest], {
    build: async () => {
      calls.push("build");
    },
  });
  await refreshWorkspaceRuntime(flow.deps);
  expect(calls).toEqual(["build"]);
  expect(flow.calls).toEqual(["read", "read", "reload"]);
  for (const failed of [stale, null]) {
    const item = controls([stale, failed], { build: async () => {} });
    await expect(refreshWorkspaceRuntime(item.deps)).rejects.toThrow("无法确认");
    expect(item.calls).not.toContain("reload");
  }
  const buildFailed = controls([stale], {
    build: async () => {
      throw Error("构建失败");
    },
  });
  await expect(refreshWorkspaceRuntime(buildFailed.deps)).rejects.toThrow("构建失败");
  expect(buildFailed.calls).not.toContain("reload");
  const live = controls([{ ...stale, mode: "live" }], {
    build: async () => {
      throw Error("unexpected");
    },
  });
  await refreshWorkspaceRuntime(live.deps);
  expect(live.calls).toEqual(["read", "reload"]);
});
