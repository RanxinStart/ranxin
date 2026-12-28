import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";

const cleanups: Array<() => void | Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function profile() {
  const base = mkdtempSync(join(tmpdir(), "ranxin-preferences-"));
  cleanups.push(() => rmSync(base, { force: true, recursive: true }));
  const directory = join(base, "Ranxin", "Workbench");
  return { base, directory, file: join(directory, "preferences-v1.json") };
}

async function serve(base: string, desktop = true) {
  const config = loadConfig({ WORKBENCH_ROOT: join(base, "source"), WORKBENCH_PORT: "0" });
  if (desktop) config.desktopProfileBase = base;
  const server = createWorkbenchServer(config);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const stop = () =>
    new Promise<void>((resolve) => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
    });
  cleanups.push(stop);
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("端口不可用");
  const origin = `http://127.0.0.1:${address.port}`;
  const url = `${origin}/api/desktop/preferences`;
  const headers = {
    "x-ranxin-preferences": "1",
    "sec-fetch-site": "same-origin",
    "sec-fetch-dest": "empty",
  };
  const get = () => fetch(url, { headers });
  const patch = (
    preferences: unknown,
    extra: Record<string, string> = {},
    metadata: Record<string, unknown> = {},
  ) =>
    fetch(url, {
      method: "PATCH",
      headers: { ...headers, origin, "content-type": "application/json", ...extra },
      body: JSON.stringify({ preferences, ...metadata }),
    });
  return { origin, url, get, patch, stop };
}

test("普通服务无接口；桌面只接受同源请求，拒绝嵌入、跨端口及简单请求", async () => {
  const { base, directory } = profile();
  const prefs = { "ranxin:theme": "dark" };
  const dev = await serve(base, false);
  expect((await dev.get()).status).toBe(404);
  expect((await dev.patch(prefs)).status).toBe(404);
  const desktop = await serve(base);
  expect((await fetch(desktop.origin)).headers.get("x-frame-options")).toBe("DENY");
  expect((await fetch(desktop.url)).status).toBe(403);
  const preflight = await fetch(desktop.url, {
    method: "OPTIONS",
    headers: {
      origin: dev.origin,
      "access-control-request-method": "PATCH",
      "access-control-request-headers": "x-ranxin-preferences",
    },
  });
  expect(preflight.ok).toBe(false);
  expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
  for (const extra of [
    { origin: "null" },
    { origin: dev.origin },
    { origin: "" },
    { origin: "https://example.org" },
    { host: new URL(dev.origin).host },
    { "sec-fetch-site": "cross-site" },
    { "sec-fetch-dest": "iframe" },
    { "x-ranxin-preferences": "" },
  ]) {
    expect((await desktop.patch(prefs, extra)).status).toBe(403);
  }
  expect((await desktop.patch(prefs, { "content-type": "text/plain" })).status).toBe(415);
  expect(existsSync(directory)).toBe(false);
});

test("偏好逐键合并、幂等、删除；换端口重启后仍能读取，文件不在工作区", async () => {
  const { base, directory, file } = profile();
  const { get, patch, stop } = await serve(base);
  const initial = await get();
  expect(initial.headers.get("cache-control")).toBe("no-store");
  expect(await initial.json()).toEqual({ preferences: {} });
  expect(existsSync(directory)).toBe(false);
  const preferences = {
    "ranxin:theme": "dark",
    "ranxin:v5:desktop:pins:1": '["/rules","/studio"]',
    "ranxin:v5:dock:pins:1": "[]",
    "ranxin:v5:desktop:position:1": "bottom",
    "ranxin:v5:desktop:illustration": "false",
    "ranxin:v5:desktop:portrait:1": "silver",
    "ranxin:v5:git:split": "true",
    "ranxin:v5:git:tree": "false",
    "ranxin:v5:overview:grid": "true",
    "ranxin:v5:services:density": "56",
    "ranxin:v5:studio:sort:1": "createdAt",
  };
  const set = await patch(preferences);
  expect(await set.json()).toEqual({ preferences });
  const changes = { "ranxin:theme": "auto", "ranxin:v5:desktop:portrait:1": "reader" };
  const remove = { "ranxin:v5:dock:pins:1": null };
  for (const result of await Promise.all([patch(changes), patch(remove), patch(changes)])) {
    expect(result.status).toBe(200);
  }
  await stop();
  const expected = {
    preferences: { ...preferences, ...changes, "ranxin:v5:dock:pins:1": undefined },
  };
  expect(readdirSync(directory)).toEqual(["settings-v1.sqlite3"]);
  const snapshot = JSON.parse(JSON.stringify(expected));
  expect(existsSync(file)).toBe(false);
  expect(existsSync(join(base, "source"))).toBe(false);
  const restarted = await serve(base);
  expect(await (await restarted.get()).json()).toEqual(snapshot);
});

test("拒绝任意键、任务路径、浏览记录、重复图标和超大数据，整批不生效", async () => {
  const { base, file } = profile();
  const { patch } = await serve(base);
  for (const payload of [
    null,
    [],
    "dark",
    { constructor: null },
    { "ranxin:theme": "blue" },
    { "ranxin:v5:git:tree": true },
    { "ranxin:v5:services:density": "99" },
    { "ranxin:theme": "light", "ranxin:v5:windows": "[]" },
    { "ranxin:v5:dock:pins:1": '["https://example.org"]' },
    { "ranxin:v5:desktop:pins:1": '["/git","/git"]' },
    { "ranxin:v5:desktop:pins:1": '["/projects/private"]' },
    { "ranxin:v5:desktop:portrait:1": "unknown" },
  ]) {
    expect((await patch(payload)).status).toBe(400);
  }
  expect((await patch({ "ranxin:theme": "a".repeat(32768) })).status).toBe(413);
  expect(existsSync(file)).toBe(false);
});

test("异常文件及硬链接拒绝读取和覆盖", async () => {
  const { base, directory, file } = profile();
  const { get, patch } = await serve(base);
  mkdirSync(directory, { recursive: true });
  const prefs = { "ranxin:theme": "light" };
  const other = join(base, "original.json");
  writeFileSync(other, JSON.stringify({ preferences: prefs }));
  linkSync(other, file);
  expect((await get()).status).toBe(409);
  expect((await patch(prefs)).status).toBe(409);
  rmSync(file);
  for (const content of ["{", '{"preferences":{"history":"private"}}', "a".repeat(9000)]) {
    writeFileSync(file, content);
    expect((await get()).status).toBe(409);
    expect((await patch(prefs)).status).toBe(409);
    expect(readFileSync(file, "utf8")).toBe(content);
  }
});

test("旧 JSON 和客户端缓存迁移只补缺项，旧文件保留，删除和晚到的旧写入不会复活", async () => {
  const { base, directory, file } = profile();
  mkdirSync(directory, { recursive: true });
  const old = { preferences: { "ranxin:theme": "dark", "ranxin:v5:git:tree": "false" } };
  writeFileSync(file, JSON.stringify(old));
  const api = await serve(base);
  expect(await (await api.get()).json()).toEqual(old);
  const writer = "12345678-1234-1234-1234-123456789abc";
  await api.patch(
    { "ranxin:theme": "light", "ranxin:v5:git:tree": null },
    {},
    { writer, ordinal: 5 },
  );
  await api.patch(
    { "ranxin:theme": "auto", "ranxin:v5:git:tree": "true" },
    {},
    { writer, ordinal: 4 },
  );
  const saveOptions = JSON.stringify({
    shortcut: "Alt",
    format: "jpeg",
    quality: 86,
    keepSmaller: true,
    pattern: "{name}",
    regex: "",
    flags: "g",
    replacement: "",
  });
  const imported = await api.patch(
    {
      "ranxin:theme": "dark",
      "ranxin:v5:git:tree": "false",
      "ranxin:stars": '["apps/ranxin-view"]',
      "ranxin:yande:save:v1": saveOptions,
    },
    {},
    { importMissing: true },
  );
  expect(await imported.json()).toEqual({
    preferences: {
      "ranxin:theme": "light",
      "ranxin:stars": '["apps/ranxin-view"]',
      "ranxin:yande:save:v1": saveOptions,
    },
  });
  expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(old);
  writeFileSync(file, "{old corrupted after successful migration");
  await api.stop();
  const restarted = await serve(base);
  const again = await restarted.patch(
    { "ranxin:v5:git:tree": "true" },
    {},
    { importMissing: true },
  );
  expect((await again.json()).preferences).not.toHaveProperty("ranxin:v5:git:tree");
  expect((await (await restarted.get()).json()).preferences["ranxin:yande:save:v1"]).toBe(
    saveOptions,
  );
  expect((await restarted.patch({ "ranxin:stars": '["D:/other"]' })).status).toBe(400);
  expect((await restarted.patch({ "ranxin:stars": '["../../outside"]' })).status).toBe(400);
  expect((await restarted.patch({ "ranxin:yande:save:v1": '{"password":"secret"}' })).status).toBe(
    400,
  );
});
