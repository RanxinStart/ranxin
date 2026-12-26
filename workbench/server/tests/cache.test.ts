import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { manageCache } from "../../scripts/cache.ts";
import type { CacheOverview, ClearCacheResult } from "../../shared/cache.ts";
import { desktopDataDirectory } from "../../shared/cache.ts";
import { createWorkbenchServer } from "../src/app.ts";
import { loadConfig } from "../src/config.ts";
import { runPendingWebviewCacheCleanup } from "../src/modules/cache/service.ts";

const cleanups: (() => Promise<void> | void)[] = [];

afterEach(async () => {
  while (cleanups.length) {
    const cleanup = cleanups.pop();
    await cleanup?.();
  }
});

function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  cleanups.push(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 30, retryDelay: 100 });
  });
  return dir;
}

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
}

function closeServer(server: ReturnType<typeof createWorkbenchServer>) {
  return new Promise<void>((resolve) => {
    if (!server.listening) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, 3000);
    server.close(() => {
      clearTimeout(timer);
      resolve();
    });
    server.closeAllConnections?.();
  });
}

async function startCacheServer(root: string, desktopProfileBase?: string) {
  const config = {
    ...loadConfig(),
    root,
    webDist: join(root, "web/dist"),
    automationBase: join(root, ".local", "automation"),
    desktopProfileBase,
  };
  const server = createWorkbenchServer(config);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  const origin = `http://127.0.0.1:${address.port}`;
  cleanups.push(() => closeServer(server));
  return { config, origin, port: address.port };
}

async function api(
  origin: string,
  path: string,
  options: {
    method?: string;
    body?: unknown;
    action?: string | null;
    headers?: Record<string, string>;
  } = {},
) {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { origin };
  if (method !== "GET") {
    headers["content-type"] = "application/json";
    if (options.action !== null) headers["x-ranxin-action"] = options.action ?? "cache-clear";
  }
  Object.assign(headers, options.headers ?? {});
  const response = await fetch(`${origin}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data, text };
}

function entryMap(overview: CacheOverview) {
  return Object.fromEntries(overview.entries.map((entry) => [entry.id, entry]));
}

test("缓存总览统一汇总各缓存体积，并拒绝未授权或不存在的清理请求", async () => {
  const root = tempDir("rx-cache-api-");
  const profileBase = tempDir("rx-cache-profile-");
  const local = join(root, ".local");
  const envCache = join(local, "automation/env-cache.json");
  write(envCache, JSON.stringify({ version: 1, values: { "s-111122223333": "staging" } }));
  const skillFile = join(local, "skill-sync-cache/abc/skill.zip");
  write(skillFile, "skill-package");
  const reportFile = join(local, "archify/reports/raw/report.json");
  write(reportFile, '{"report":true}');
  const findingsFile = join(local, "archify/workbench/findings.json");
  write(findingsFile, '{"findings":[]}');
  const installFile = join(local, "archify/archify-0123456789abcdef0123456789abcdef/package.json");
  write(installFile, '{"name":"archify"}');

  const appData = join(profileBase, desktopDataDirectory);
  const mainCache = join(appData, "EBWebView/Default/Cache/cache.bin");
  const mainStorage = join(appData, "EBWebView/Default/Local Storage/leveldb/data.ldb");
  const mainShader = join(appData, "EBWebView/ShaderCache/shader.bin");
  write(mainCache, "main-cache");
  write(mainStorage, "keep-main-storage");
  write(mainShader, "shader");
  const browserCache = join(appData, "web-browser/EBWebView/Default/Cache/browser.bin");
  const browserCookies = join(appData, "web-browser/EBWebView/Default/Network/Cookies");
  write(browserCache, "browser-cache");
  write(browserCookies, "keep-cookies");

  const { origin, config } = await startCacheServer(root, profileBase);

  const response = await api(origin, "/api/cache");
  expect(response.status).toBe(200);
  const overview = response.data as CacheOverview;
  const entries = entryMap(overview);
  expect(Object.keys(entries).sort()).toEqual(
    ["archify-reports", "automation-env", "skill-sync", "webview-browser", "webview-main"].sort(),
  );
  expect(entries["automation-env"]?.sizeBytes).toBeGreaterThan(0);
  expect(entries["skill-sync"]?.sizeBytes).toBe("skill-package".length);
  expect(entries["archify-reports"]?.sizeBytes).toBe(
    '{"report":true}'.length + '{"findings":[]}'.length,
  );
  expect(entries["webview-main"]?.sizeBytes).toBe("main-cache".length + "shader".length);
  expect(entries["webview-browser"]?.sizeBytes).toBe("browser-cache".length);
  expect(entries["webview-main"]?.clearMode).toBe("restart");
  expect(overview.totalBytes).toBe(
    overview.entries.reduce((sum, entry) => sum + entry.sizeBytes, 0),
  );

  const noAction = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["skill-sync"] },
    action: null,
  });
  expect(noAction.status).toBe(403);
  const crossSite = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["skill-sync"] },
    headers: { "sec-fetch-site": "cross-site" },
  });
  expect(crossSite.status).toBe(403);
  const badBody = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: "skill-sync" },
  });
  expect(badBody.status).toBe(400);
  const unknown = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["not-a-cache"] },
  });
  expect(unknown.status).toBe(400);

  const clearedImmediate = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["skill-sync", "archify-reports", "automation-env"] },
  });
  expect(clearedImmediate.status).toBe(200);
  const result = clearedImmediate.data as ClearCacheResult;
  expect(result.cleared.sort()).toEqual(["archify-reports", "automation-env", "skill-sync"].sort());
  const afterImmediate = entryMap(result.overview);
  expect(afterImmediate["skill-sync"]?.sizeBytes).toBe(0);
  expect(afterImmediate["archify-reports"]?.sizeBytes).toBe(0);
  expect(afterImmediate["automation-env"]?.sizeBytes).toBe(0);
  expect(existsSync(skillFile)).toBe(false);
  expect(existsSync(reportFile)).toBe(false);
  expect(existsSync(findingsFile)).toBe(false);
  expect(existsSync(installFile)).toBe(true);
  expect(existsSync(envCache)).toBe(false);

  const scheduled = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["webview-main"] },
  });
  expect(scheduled.status).toBe(200);
  const afterSchedule = entryMap((scheduled.data as ClearCacheResult).overview);
  expect(afterSchedule["webview-main"]?.pendingRestart).toBe(true);
  expect(afterSchedule["webview-browser"]?.pendingRestart).toBe(false);
  expect(existsSync(mainCache)).toBe(true);

  const cleanup = runPendingWebviewCacheCleanup(config);
  expect(cleanup.cleared).toEqual(["webview-main"]);
  expect(cleanup.failed).toEqual([]);
  expect(existsSync(mainCache)).toBe(false);
  expect(existsSync(mainShader)).toBe(false);
  expect(existsSync(mainStorage)).toBe(true);
  expect(existsSync(browserCache)).toBe(true);

  const scheduledBrowser = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["webview-browser"] },
  });
  expect(scheduledBrowser.status).toBe(200);
  const browserCleanup = runPendingWebviewCacheCleanup(config);
  expect(browserCleanup.cleared).toEqual(["webview-browser"]);
  expect(existsSync(browserCache)).toBe(false);
  expect(existsSync(browserCookies)).toBe(true);

  const finalOverview = await api(origin, "/api/cache");
  const afterCleanup = entryMap(finalOverview.data as CacheOverview);
  expect(afterCleanup["webview-main"]?.pendingRestart).toBe(false);
  expect(afterCleanup["webview-main"]?.sizeBytes).toBe(0);
});

test("非桌面模式不展示或清理 WebView 缓存", async () => {
  const root = tempDir("rx-cache-node-");
  const { origin } = await startCacheServer(root);
  const response = await api(origin, "/api/cache");
  expect(response.status).toBe(200);
  const ids = (response.data as CacheOverview).entries.map((entry) => entry.id);
  expect(ids).not.toContain("webview-main");
  expect(ids).not.toContain("webview-browser");
  const rejected = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["webview-main"] },
  });
  expect(rejected.status).toBe(400);
});
test("批量清理区分已清理、待启动和受保护数据，并仅审计缓存 ID", async () => {
  const root = tempDir("rx-cache-all-");
  const base = tempDir("rx-cache-host-");
  const { origin, config } = await startCacheServer(root, base);
  const envCache = join(root, ".local/automation/env-cache.json");
  const registry = join(root, ".local/automation/registry.json");
  const profile = join(base, desktopDataDirectory, "EBWebView/Default");
  const offline = join(profile, "Service Worker/CacheStorage/offline");
  const code = join(profile, "Code Cache/index");
  write(envCache, "label-not-returned");
  write(registry, "protected");
  write(offline, "offline-page");
  write(code, "code");
  const ids = ["automation-env", "webview-main", "automation-env", "webview-browser"];
  const result = await api(origin, "/api/cache/clear", { method: "POST", body: { ids } });
  expect(result.status).toBe(200);
  const data = result.data as ClearCacheResult;
  expect(data.cleared).toEqual(["automation-env"]);
  expect(data.scheduled).toEqual(["webview-main", "webview-browser"]);
  expect(data.failed).toHaveLength(0);
  expect(result.text).not.toContain("label-not-returned");
  expect(existsSync(code)).toBe(true);
  expect(existsSync(envCache)).toBe(false);
  expect(runPendingWebviewCacheCleanup(config).cleared).toEqual(data.scheduled);
  expect(existsSync(code)).toBe(false);
  expect(existsSync(offline)).toBe(true);
  expect(existsSync(registry)).toBe(true);
  const log = readFileSync(join(root, ".local/cache/actions.jsonl"), "utf8");
  expect(log).not.toContain("label-not-returned");
  expect(log).toContain("automation-env");
  expect(log).toContain("schedule");
});

test("无法清理用户数据、任意路径和不可信来源，混合请求无部分删除", async () => {
  const root = tempDir("rx-cache-validation-");
  const { origin } = await startCacheServer(root);
  const skill = join(root, ".local/skill-sync-cache/skill.zip");
  write(skill, "package");
  for (const ids of [
    [],
    ["skill-sync", "../registry"],
    ["local-ui"],
    ["constructor"],
    ["skill-sync", null],
    ["*"],
  ]) {
    expect((await api(origin, "/api/cache/clear", { method: "POST", body: { ids } })).status).toBe(
      400,
    );
  }
  const body = { ids: ["skill-sync"] };
  expect(
    (
      await api(origin, "/api/cache/clear", {
        method: "POST",
        body: { ...body, path: "directory" },
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await api(origin, "/api/cache/clear", {
        method: "POST",
        body,
        headers: { origin: "http://127.0.0.1:1234" },
      })
    ).status,
  ).toBe(403);
  expect(
    (await api(origin, "/api/cache", { headers: { origin: "http://127.0.0.1:1234" } })).status,
  ).toBe(403);
  const response = await fetch(`${origin}/api/cache/clear`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-ranxin-action": "cache-clear" },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(403);
  expect(existsSync(skill)).toBe(true);
});

test("拒绝目录联接与硬链接，清理失败时保留整组文件", async () => {
  const root = tempDir("rx-cache-link-");
  const outside = tempDir("rx-cache-out-");
  const { origin } = await startCacheServer(root);
  const folder = join(root, ".local/skill-sync-cache");
  const file = join(folder, "skill.zip");
  const target = join(outside, "existing");
  write(file, "cache");
  write(target, "untouched");
  symlinkSync(outside, join(folder, "nested"), process.platform === "win32" ? "junction" : "dir");
  const env = join(root, ".local/automation/env-cache.json");
  write(env, "safe-label");
  const overview = (await api(origin, "/api/cache")).data as CacheOverview;
  expect(entryMap(overview)["skill-sync"]?.unavailable).toBe(true);
  const post = () =>
    api(origin, "/api/cache/clear", {
      method: "POST",
      body: { ids: ["automation-env", "skill-sync"] },
    });
  expect((await post()).status).toBe(409);
  expect(existsSync(env)).toBe(true);
  expect(existsSync(file)).toBe(true);
  expect(readFileSync(target, "utf8")).toBe("untouched");
  const linked = join(root, ".local/archify/reports");
  mkdirSync(linked, { recursive: true });
  linkSync(target, join(linked, "test-hard-link"));
  expect(
    (await api(origin, "/api/cache/clear", { method: "POST", body: { ids: ["archify-reports"] } }))
      .status,
  ).toBe(409);
  expect(existsSync(join(linked, "test-hard-link"))).toBe(true);
});

test("下次启动重新检查 WebView 父路径，异常清理留待重试", async () => {
  const root = tempDir("rx-cache-retry-");
  const outside = tempDir("rx-cache-other-");
  const base = tempDir("rx-cache-host-");
  const { origin, config } = await startCacheServer(root, base);
  const scheduled = await api(origin, "/api/cache/clear", {
    method: "POST",
    body: { ids: ["webview-main"] },
  });
  expect(scheduled.status).toBe(200);
  const source = join(outside, "EBWebView/Default/Cache/other");
  write(source, "other profile");
  symlinkSync(
    outside,
    join(base, desktopDataDirectory),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(runPendingWebviewCacheCleanup(config)).toEqual({ cleared: [], failed: ["webview-main"] });
  expect(readFileSync(source, "utf8")).toBe("other profile");
  expect(existsSync(join(root, ".local/cache/webview-pending.json"))).toBe(true);
});

test("CLI 拒绝非工作台端口、通配符和不受管的清理范围", async () => {
  await expect(manageCache(["list"], 23601)).rejects.toThrow("端口无效");
  await expect(manageCache(["clear", "*"], 23600)).rejects.toThrow("用法");
  await expect(manageCache(["clear", "local-ui"], 23600)).rejects.toThrow("用法");
  await expect(manageCache(["clear"], 23600)).rejects.toThrow("用法");
});

test("CLI 只向当前仓库的本机服务定向请求，先查后清，不跟随重定向", async () => {
  const root = tempDir("rx-cache-cli-");
  const { origin } = await startCacheServer(root);
  const file = join(root, ".local/skill-sync-cache/fixture.bin");
  write(file, "cached");
  const calls: string[] = [];
  const send = async (url: string, options: RequestInit) => {
    const path = new URL(url).pathname;
    expect(url).toBe(`http://127.0.0.1:23600${path}`);
    expect(options.redirect).toBe("error");
    const headers = new Headers(options.headers);
    expect(headers.get("origin")).toBe("http://127.0.0.1:23600");
    headers.set("origin", origin);
    calls.push(path);
    return fetch(origin + path, { ...options, headers });
  };
  await expect(
    manageCache(["clear", "skill-sync"], 23600, async () =>
      Response.json({ repositoryRoot: "other-repo" }),
    ),
  ).rejects.toThrow("不匹配");
  expect(existsSync(file)).toBe(true);
  const result = await manageCache(["clear", "skill-sync"], 23600, send);
  expect(calls).toEqual(["/api/cache", "/api/cache/clear"]);
  expect("cleared" in result && result.cleared).toEqual(["skill-sync"]);
  expect(existsSync(file)).toBe(false);
});
