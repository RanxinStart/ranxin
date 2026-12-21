import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DesktopMode } from "../../shared/desktop-mode-types.ts";
import { desktopProfile } from "../../shared/desktop-profile.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function fixture(alternate = false) {
  const base = mkdtempSync(join(realpathSync.native(tmpdir()), "rx-mode-"));
  cleanups.push(() => rmSync(base, { recursive: true, force: true }));
  const root = alternate ? join(base, "other") : base;
  for (const file of ["server/src/index.ts", "web/index.html", "web/dist/index.html"]) {
    const path = join(root, file);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "");
  }
  const file = join(base, ".local", "desktop.json");
  if (alternate) {
    mkdirSync(join(base, ".local"));
    writeFileSync(file, '{"root":"other","mode":"built"}');
  }
  return { base, root, file };
}

async function serve(f: ReturnType<typeof fixture>, mode?: DesktopMode) {
  const config = loadConfig({ WORKBENCH_ROOT: f.root, WORKBENCH_PORT: "0" });
  if (mode) config.desktopLaunch = { base: f.base, mode };
  const server = createWorkbenchServer(config);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("端口不可用");
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/api/desktop/mode`;
  const headers = {
    "x-ranxin-preferences": "1",
    "sec-fetch-site": "same-origin",
    "sec-fetch-dest": "empty",
  };
  return {
    url,
    get: () => fetch(url, { headers }),
    patch: (data: unknown, extra = {}) =>
      fetch(url, {
        method: "PATCH",
        headers: { ...headers, origin, "content-type": "application/json", ...extra },
        body: JSON.stringify(data),
      }),
  };
}

test("正式工作台保存下次模式，当前不变；重启后读取同一选择并可切回", async () => {
  const f = fixture();
  const built = await serve(f, "built");
  expect(await (await built.get()).json()).toEqual({ running: "built", selected: "built" });
  expect(existsSync(f.file)).toBe(false);
  expect(await (await built.patch({ mode: "live" })).json()).toEqual({
    running: "built",
    selected: "live",
  });
  expect(desktopProfile(f.base).mode).toBe("live");
  expect(await (await built.get()).json()).toEqual({ running: "built", selected: "live" });
  const live = await serve(f, "live");
  expect(await (await live.get()).json()).toEqual({ running: "live", selected: "live" });
  expect(await (await live.patch({ mode: "built" })).json()).toEqual({
    running: "live",
    selected: "built",
  });
  expect(desktopProfile(f.base).mode).toBe("built");
});

test("拒绝普通服务、跨源、非法字段和配置中的路径变化", async () => {
  const f = fixture(true);
  const dev = await serve(f);
  const desktop = await serve(f, "built");
  expect((await dev.get()).status).toBe(404);
  expect((await fetch(desktop.url)).status).toBe(403);
  expect((await desktop.patch({ mode: "live" }, { origin: "https://example.org" })).status).toBe(
    403,
  );
  expect((await desktop.patch({ mode: "live" }, { "sec-fetch-site": "cross-site" })).status).toBe(
    403,
  );
  expect((await desktop.patch({ mode: "live", root: "../other" })).status).toBe(400);
  expect((await desktop.patch({ mode: "dev" })).status).toBe(400);
  expect((await desktop.patch({ mode: "live" })).status).toBe(200);
  expect(JSON.parse(readFileSync(f.file, "utf8"))).toEqual({ root: "other", mode: "live" });
  writeFileSync(f.file, '{"root":"missing","mode":"live"}');
  expect((await desktop.patch({ mode: "built" })).status).toBe(409);
  expect(JSON.parse(readFileSync(f.file, "utf8"))).toEqual({ root: "missing", mode: "live" });
});

test("目标模式缺少入口、损坏或硬链接配置时不改写原文件", async () => {
  const f = fixture();
  const desktop = await serve(f, "built");
  rmSync(join(f.root, "web/index.html"));
  expect((await desktop.patch({ mode: "live" })).status).toBe(409);
  expect(existsSync(f.file)).toBe(false);
  mkdirSync(join(f.base, ".local"));
  writeFileSync(f.file, "{");
  expect((await desktop.patch({ mode: "built" })).status).toBe(409);
  expect(readFileSync(f.file, "utf8")).toBe("{");
  rmSync(f.file);
  const original = join(f.base, "original.json");
  writeFileSync(original, '{"mode":"live"}');
  linkSync(original, f.file);
  expect((await desktop.patch({ mode: "built" })).status).toBe(409);
  expect(readFileSync(original, "utf8")).toBe('{"mode":"live"}');
});
