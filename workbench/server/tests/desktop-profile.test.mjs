import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopProfile } from "../../scripts/desktop.mjs";

const prefix = join(realpathSync.native(tmpdir()), "ranxin-desktop-");
let base;
afterEach(() => {
  if (base?.startsWith(prefix)) rmSync(base, { recursive: true, force: true });
});

function fixture() {
  base = mkdtempSync(prefix);
  mkdirSync(join(base, ".local"));
  for (const file of [
    "server/src/index.ts",
    "web/dist/index.html",
    "other/server/src/index.ts",
    "other/web/index.html",
  ]) {
    const path = join(base, file);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "");
  }
  return (text) => writeFileSync(join(base, ".local", "desktop.json"), text);
}

test("桌面默认运行同目录 built，可切换至未构建的可信工作台 live", () => {
  const select = fixture();
  expect(desktopProfile(base)).toMatchObject({ directory: base, mode: "built" });
  select('{"root":"other","mode":"live"}');
  expect(desktopProfile(base)).toMatchObject({ directory: join(base, "other"), mode: "live" });
  select('{"root":"other"}');
  expect(() => desktopProfile(base)).toThrow("web/dist/index.html");
});

test("拒绝无效配置、远程位置和自定义命令，不回退至默认工作台", () => {
  const select = fixture();
  for (const text of [
    "{",
    "null",
    "[]",
    '{"mode":"dev"}',
    '{"url":"http://localhost:23600"}',
    '{"command":"start"}',
    '{"root":"//remote/app"}',
    '{"root":"http://other"}',
    '{"root":"missing"}',
  ]) {
    select(text);
    expect(() => desktopProfile(base)).toThrow();
  }
});
