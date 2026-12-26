import { expect, test } from "bun:test";
import { join } from "node:path";
import { knownCommand, matchesRuntime } from "../../scripts/desktop-reuse.mjs";

const bun = process.execPath;
const root = "D:/workbench";
const entry = join(root, "server/src/index.ts");
const hash = "a".repeat(64);
const time = "2026-12-26T00:00:00.000Z";
const built =
  '<meta name="workbench-build" content="' + hash + "|" + time + '"><div id="app"></div>';
const report = {
  mode: "desktop",
  backendSource: hash,
  backendRunning: { source: "b".repeat(64) },
  frontendBuilt: { source: hash, builtAt: time },
};

test("仅接受固定工作台启动命令，不接受任意 Bun 服务", () => {
  const cmd = '"' + bun + '" ';
  expect(knownCommand(cmd + "server/src/index.ts", bun, root, entry)).toBe(true);
  expect(
    knownCommand(
      cmd + "--no-install --no-env-file scripts/desktop.mjs --desktop",
      bun,
      root,
      entry,
    ),
  ).toBe(true);
  expect(knownCommand(cmd + "server/src/index.ts --extra", bun, root, entry)).toBe(false);
  expect(knownCommand(cmd + "other/server/src/index.ts", bun, root, entry)).toBe(false);
  expect(knownCommand(cmd + "run dev", bun, root, entry)).toBe(false);
  expect(knownCommand('"D:/wrong/bun.exe" server/src/index.ts', bun, root, entry)).toBe(false);
});

test("指纹正确但运行版本较旧时允许复用，页面或项目不匹配拒绝", () => {
  expect(matchesRuntime(report, hash, built, built)).toBe(true);
  expect(matchesRuntime(report, null, built, built)).toBe(false);
  expect(matchesRuntime(report, "c".repeat(64), built, built)).toBe(false);
  expect(matchesRuntime(report, hash, '<div id="app"></div>', built)).toBe(false);
  expect(matchesRuntime({ ...report, mode: "standalone" }, hash, built, built)).toBe(false);
  expect(matchesRuntime({ ...report, frontendBuilt: null }, hash, built, built)).toBe(false);
  const live = { ...report, mode: "live", frontendBuilt: null };
  expect(
    matchesRuntime(live, hash, '<script src="/@vite/client"></script><div id="app"></div>', null),
  ).toBe(true);
  expect(matchesRuntime(live, hash, '<div id="app"></div>', null)).toBe(false);
});
