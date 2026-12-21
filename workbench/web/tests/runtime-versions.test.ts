import { expect, test } from "bun:test";
import type { RuntimeVersionReport } from "../../shared/runtime-version-types.ts";
import { versionStatus } from "../src/lib/runtimeVersions";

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
    alert: false,
  });
});

test("只在确实有新构建时建议刷新；另行标识尚未构建的源码", () => {
  expect(versionStatus(loaded, { ...report, frontendSource: "b".repeat(64) })).toMatchObject({
    frontend: "current",
    rebuild: true,
    alert: false,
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
