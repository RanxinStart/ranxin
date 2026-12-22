import { afterAll, beforeEach, expect, test } from "bun:test";
import axios, { type AxiosAdapter, AxiosError } from "axios";

const kv = new Map<string, string>();
const ow = Object.getOwnPropertyDescriptor(globalThis, "window"),
  ol = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
Object.defineProperty(globalThis, "window", {
  value: { location: { origin: "http://tools.test" } },
  configurable: true,
});
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => kv.get(k) ?? null,
    setItem: (k: string, v: string) => kv.set(k, v),
    removeItem: (k: string) => kv.delete(k),
  },
  configurable: true,
});
const auth = await import("../src/auth/useAuth");
const { apiClient } = await import("../src/composables/useApi");
const workspace = await import("../src/tools/PromptComposer/composables/useComposerWorkspace");
const oldA = axios.defaults.adapter,
  oldB = apiClient.defaults.adapter;
let calls: string[] = [],
  deny = false,
  id = 0,
  lastBearer = "";
const adapter: AxiosAdapter = async (config) => {
  lastBearer = String(config.headers.get("Authorization") ?? "");
  calls.push(config.method + " " + config.url);
  const response = {
    config,
    status: 200,
    statusText: "OK",
    headers: {},
    data: config.url === "/api/auth/login" ? { token: "fixture-" + ++id } : {},
  };
  if (deny && config.url !== "/api/auth/login")
    throw new AxiosError("Unauthorized", undefined, config, undefined, {
      ...response,
      status: 401,
    });
  return response;
};
beforeEach(() => {
  auth.logout();
  auth.dismissWriteLogin();
  calls = [];
  deny = false;
  axios.defaults.adapter = apiClient.defaults.adapter = adapter;
});
afterAll(() => {
  axios.defaults.adapter = oldA;
  apiClient.defaults.adapter = oldB;
  for (const [key, desc] of [
    ["window", ow],
    ["localStorage", ol],
  ] as const) {
    if (desc) Object.defineProperty(globalThis, key, desc);
    else Reflect.deleteProperty(globalThis, key);
  }
});
test("匿名可读，写入打开登录但取消和重新登录均不自动重放", async () => {
  await apiClient.get("/memos");
  expect(lastBearer).toBe("");
  await expect(apiClient.post("/memos", { title: "本地样例" })).rejects.toThrow("未写入");
  expect(auth.writeLoginOpen.value).toBe(true);
  auth.dismissWriteLogin();
  expect(calls).toEqual(["get /memos"]);
  expect(auth.writeLoginOpen.value).toBe(false);
  const t = await auth.login("test", "local-fixture");
  expect(calls).toHaveLength(2);
  await apiClient.post("/memos", { title: "本地样例" });
  expect(lastBearer).toBe(`Bearer ${t}`);
  expect(calls).toHaveLength(3);
});
test("401 不重放；失效弹一次，迟到的 401 不影响新会话", async () => {
  const a = await auth.login("test", "local-fixture");
  deny = true;
  await expect(apiClient.delete("/memos/1")).rejects.toThrow("登录已失效");
  expect(auth.getAuthToken()).toBe("");
  expect(auth.writeLoginOpen.value).toBe(true);
  expect(calls.filter((x) => x.startsWith("delete"))).toHaveLength(1);
  const b = await auth.login("test", "local-fixture");
  expect(auth.clearAuthOnUnauthorized(a)).toBe(false);
  expect(auth.getAuthToken()).toBe(b);
  expect(auth.writeLoginOpen.value).toBe(false);
});
test("不向站外附带登录身份", async () => {
  await auth.login("test", "local-fixture");
  await expect(apiClient.post("https://other.invalid/api/example")).rejects.toThrow("同源");
  expect(calls).toEqual(["post /api/auth/login"]);
});
test("构建台读取与匿名编辑不发 PUT，登录不会重放；手动保存后恢复正常自动保存", async () => {
  await workspace.loadWorkspace();
  await Bun.sleep(500);
  expect(calls).toEqual(["get /prompt-composer/workspace"]);
  workspace.useComposerWorkspaceStore().roleState.value.extra = "匿名本页修改";
  await Bun.sleep(500);
  expect(workspace.manualSaveNeeded.value).toBe(true);
  expect(auth.writeLoginOpen.value).toBe(false);
  expect(calls).toHaveLength(1);
  await auth.login("test", "local-fixture");
  await Bun.sleep(500);
  expect(calls).toHaveLength(2);
  await workspace.saveWorkspaceExplicitly();
  expect(calls.at(-1)).toBe("put /prompt-composer/workspace");
  expect(workspace.manualSaveNeeded.value).toBe(false);
  workspace.useComposerWorkspaceStore().roleState.value.extra = "已登录修改";
  await Bun.sleep(500);
  expect(calls.filter((x) => x.startsWith("put"))).toHaveLength(2);
  deny = true;
  workspace.useComposerWorkspaceStore().roleState.value.extra = "登录已过期";
  await Bun.sleep(500);
  expect(auth.getAuthToken()).toBe("");
  expect(auth.writeLoginOpen.value).toBe(false);
  expect(workspace.manualSaveNeeded.value).toBe(true);
  workspace.useComposerWorkspaceStore().roleState.value.extra = "继续本地编辑";
  await Bun.sleep(500);
  expect(calls.filter((x) => x.startsWith("put"))).toHaveLength(3);
});

test("嵌入页面不得发送主账号凭据", async () => {
  Object.defineProperty(window, "top", { configurable: true, value: {} });
  try {
    expect(auth.isEmbeddedLogin()).toBe(true);
    await expect(auth.login("test", "local-fixture")).rejects.toThrow("独立页面");
    expect(calls).toEqual([]);
    expect(auth.getAuthToken()).toBe("");
  } finally {
    Reflect.deleteProperty(window, "top");
  }
});

test("登录等待有上限，异常响应不得变为可写身份", async () => {
  axios.defaults.adapter = async (config) => {
    expect(config.timeout).toBe(15000);
    return {
      config,
      status: 200,
      statusText: "OK",
      headers: {},
      data: { token: { invalid: true } },
    };
  };
  await expect(auth.login("test", "local-fixture")).rejects.toThrow("有效身份");
  expect(auth.getAuthToken()).toBe("");
});

test("取消正在等待的登录不会建立会话", async () => {
  const cancel = new AbortController();
  axios.defaults.adapter = async (config) => {
    expect(config.signal).toBe(cancel.signal);
    cancel.abort();
    return { config, status: 200, statusText: "OK", headers: {}, data: { token: "fixture" } };
  };
  await expect(auth.login("test", "local-fixture", cancel.signal)).rejects.toThrow();
  expect(auth.getAuthToken()).toBe("");
});

test("静态预览的 HTML 不作为业务数据，合法纯文本仍可读", async () => {
  apiClient.defaults.adapter = async (config) => ({
    config,
    status: 200,
    statusText: "OK",
    headers: { "content-type": "text/html; charset=utf-8" },
    data: "<!doctype html>",
  });
  await expect(apiClient.get("/memos")).rejects.toThrow("预览未连接");
  apiClient.defaults.adapter = async (config) => ({
    config,
    status: 200,
    statusText: "OK",
    headers: { "content-type": "text/plain" },
    data: "OK",
  });
  expect(await apiClient.get("/health")).toBe("OK");
});
