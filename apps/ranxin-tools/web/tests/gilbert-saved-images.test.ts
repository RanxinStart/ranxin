import { expect, test } from "bun:test";
import axios, { type AxiosAdapter } from "axios";
import { effectScope } from "vue";
import { login, logout, sessionVersion } from "../src/auth/useAuth";
import { apiClient } from "../src/composables/useApi";
import { fetchSavedPng } from "../src/tools/GilbertObfuscator/api";
import {
  filterSavedImages,
  isGalleryPreviewUnavailable,
  parseSavedImage,
  parseSavedImages,
  parseSavedImageUpload,
  requireSavedImageRemoval,
  savedImageTime,
} from "../src/tools/GilbertObfuscator/composables/savedImageRecords";
import { useGilbertImages } from "../src/tools/GilbertObfuscator/composables/useGilbertImages";

test("只有确认的预览回退会阻止保存，临时网络或格式错误不阻止", () => {
  for (const html of ["<!doctype html><html>SPA</html>", "  <html>SPA</html>"]) {
    try {
      parseSavedImages(html);
      throw new Error("应识别 HTML");
    } catch (error) {
      expect(isGalleryPreviewUnavailable(error)).toBe(true);
    }
  }
  expect(
    isGalleryPreviewUnavailable(new Error("当前预览未连接工具 API，请在已连接服务的页面操作")),
  ).toBe(true);
  expect(isGalleryPreviewUnavailable(new Error("Gateway Timeout"))).toBe(false);
  expect(isGalleryPreviewUnavailable(new Error("云端图片列表响应格式异常"))).toBe(false);
});

test("预签名上传只接收 HTTPS 且不接受用户信息，保留后端签名原串", () => {
  const cos_key = "fixture/a.png";
  const upload_url = "https://example.invalid/a.png?figure=a%2fb&sig=x+y";
  expect(parseSavedImageUpload({ upload_url, cos_key })).toEqual({ upload_url, cos_key });
  for (const url of [
    "http://example.invalid/a.png",
    "https://",
    "https://foo@example.invalid/a.png",
    "javascript:alert(1)",
  ]) {
    expect(() => parseSavedImageUpload({ upload_url: url, cos_key })).toThrow("格式异常");
  }
  expect(() => parseSavedImageUpload({ upload_url, cos_key: " " })).toThrow("格式异常");
});

test("无明确删除确认时不更新本地列表", () => {
  expect(() => requireSavedImageRemoval({ success: true })).not.toThrow();
  for (const value of [null, "<html>", {}, { success: false }, { success: "true" }]) {
    expect(() => requireSavedImageRemoval(value)).toThrow("删除未确认");
  }
});

const record = {
  id: "fixture-a",
  cos_key: "fixture/a.png",
  cos_url: "https://example.invalid/a.png",
  filename: "a.png",
  width: 160,
  height: 120,
  size_bytes: 1024,
  created_at: "2026-12-22T00:00:00Z",
};
test("200 HTML 回退响应不被当成图片列表", () => {
  expect(() => parseSavedImages("<!doctype html><html>SPA</html>")).toThrow("未连接");
  expect(() => parseSavedImages({ data: [record] })).toThrow("格式");
});
test("仅合法的图片记录进入图库，重复ID和COS键不会重复显示", () => {
  expect(parseSavedImages([record, { ...record }, { ...record, id: "other" }])).toEqual([record]);
  expect(parseSavedImages([])).toEqual([]);
});
test("非法图片字段、危险URL和错误日期均被拒绝", () => {
  expect(() => parseSavedImage({ ...record, cos_url: "javascript:alert(1)" })).toThrow();
  expect(() => parseSavedImages([{ ...record, size_bytes: undefined }])).toThrow();
  expect(() => parseSavedImage({ ...record, created_at: "Invalid Date" })).toThrow();
});

test("图库支持文件名、常用尺寸写法与本地显示时间搜索", () => {
  const list = [record, { ...record, filename: "B.png", width: 320 }];
  for (const query of ["A.PNG", "160 × 120", "160x120", " 160 X 120 "])
    expect(filterSavedImages(list, query)).toEqual([record]);
  expect(filterSavedImages(list, savedImageTime(record.created_at))).toEqual(list);
  expect(filterSavedImages(list, "  ")).toBe(list);
  expect(filterSavedImages(list, "missing")).toEqual([]);
});

test("打开与下载使用 PNG 原始字节，不携带凭证，拒绝异常响应与过期会话", async () => {
  const oldFetch = globalThis.fetch;
  const bytes = Uint8Array.fromBase64(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7ZkAAAAASUVORK5CYII=",
  );
  let response = new Response(bytes);
  const controller = new AbortController();
  globalThis.fetch = Object.assign(
    async (url: string | URL | Request, init?: RequestInit) => {
      expect(url).toBe(record.cos_url);
      expect(init?.credentials).toBe("omit");
      expect(init?.redirect).toBe("error");
      expect(init?.signal).toBe(controller.signal);
      return response;
    },
    { preconnect: oldFetch.preconnect },
  );
  try {
    const file = await fetchSavedPng(record, controller.signal);
    expect(file.name).toBe(record.filename);
    expect(file.type).toBe("image/png");
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
    response = new Response("<html>", { headers: { "Content-Type": "image/png" } });
    await expect(fetchSavedPng(record, controller.signal)).rejects.toThrow("PNG");
    response = new Response(null, { status: 404 });
    await expect(fetchSavedPng(record, controller.signal)).rejects.toThrow("404");
    response = new Response(null, { headers: { "Content-Length": String(61 * 1024 * 1024) } });
    await expect(fetchSavedPng(record, controller.signal)).rejects.toThrow("60 MB");
    response = new Response(bytes);
    const pending = fetchSavedPng(record, controller.signal);
    logout();
    await expect(pending).rejects.toThrow("身份已改变");
  } finally {
    globalThis.fetch = oldFetch;
  }
});

test("会话切换会清空图库，过期请求不能覆盖新列表", async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldAdapter = apiClient.defaults.adapter;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { origin: "https://fixture.invalid" } },
  });
  const scope = effectScope();
  const gallery = scope.run(useGilbertImages);
  const pending = Promise.withResolvers<(typeof record)[]>();
  const started = Promise.withResolvers<void>();
  let data = Promise.resolve([record]);
  apiClient.defaults.adapter = async (config) => {
    if (data === pending.promise) started.resolve();
    return { config, status: 200, statusText: "OK", headers: {}, data: await data };
  };
  try {
    if (!gallery) throw new Error("创建图库失败");
    await gallery.refresh();
    expect(gallery.images.value).toEqual([record]);
    data = pending.promise;
    const oldRefresh = gallery.refresh();
    await started.promise;
    const next = { ...record, id: "new" };
    data = Promise.resolve([next]);
    logout();
    expect(gallery.images.value).toEqual([]);
    await gallery.refresh();
    pending.resolve([record]);
    await oldRefresh;
    expect(gallery.images.value).toEqual([next]);
  } finally {
    scope.stop();
    apiClient.defaults.adapter = oldAdapter;
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("隔离预览重试不能瞬时解禁；只有取得有效云端列表才启用保存", async () => {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousAdapter = apiClient.defaults.adapter;
  type Fixture = { data: unknown; headers: Record<string, string> };
  let response: Promise<Fixture> = Promise.resolve({
    data: "<!doctype html><html>SPA</html>",
    headers: { "content-type": "text/html; charset=utf-8" },
  });
  const adapter: AxiosAdapter = async (config) => {
    expect(config.url).toBe("/gilbert-images");
    return { ...(await response), config, status: 200, statusText: "OK" };
  };
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { origin: "https://fixture.invalid" } },
  });
  apiClient.defaults.adapter = adapter;
  try {
    const isolated = useGilbertImages();
    expect(isolated.canSaveToCos.value).toBe(false);
    await isolated.refresh();
    expect(isolated.canSaveToCos.value).toBe(false);
    expect(isolated.images.value).toEqual([]);
    expect(isolated.savedError.value).toContain("未连接");
    const pending = Promise.withResolvers<Fixture>();
    response = pending.promise;
    const retry = isolated.refresh();
    expect(isolated.canSaveToCos.value).toBe(false);
    expect(isolated.savedError.value).toContain("未连接");
    pending.resolve({ data: [record], headers: { "content-type": "application/json" } });
    await retry;
    expect(isolated.canSaveToCos.value).toBe(true);
    expect(isolated.images.value).toEqual([record]);

    apiClient.defaults.adapter = async () => {
      throw new Error("网络超时");
    };
    await isolated.refresh();
    expect(isolated.savedError.value).toBe("网络超时");
    expect(isolated.canSaveToCos.value).toBe(true);
    expect(isolated.images.value).toEqual([record]);
    const fresh = useGilbertImages();
    await fresh.refresh();
    expect(fresh.savedError.value).toBe("网络超时");
    expect(fresh.canSaveToCos.value).toBe(true);
  } finally {
    apiClient.defaults.adapter = previousAdapter;
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("模拟保存仅签发并上传一次；会话改变后不发登记请求", async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldApiAdapter = apiClient.defaults.adapter;
  const oldAuthAdapter = axios.defaults.adapter;
  const oldFetch = globalThis.fetch;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { location: { origin: "https://fixture.invalid" } },
  });
  axios.defaults.adapter = async (config) => ({
    config,
    status: 200,
    statusText: "OK",
    headers: {},
    data: { token: "gallery-test-session" },
  });
  const calls: string[] = [];
  apiClient.defaults.adapter = async (config) => {
    expect(config.headers.get("Authorization")).toBe("Bearer gallery-test-session");
    expect(config.url).toBe("/gilbert-images/upload-url");
    calls.push("签发");
    return {
      config,
      status: 200,
      statusText: "OK",
      headers: {},
      data: {
        upload_url: "https://fixture-cos.invalid/signed?a=b",
        cos_key: "fixture/picture.png",
      },
    };
  };
  globalThis.fetch = Object.assign(
    async (url: string | URL | Request, init?: RequestInit) => {
      expect(url).toBe("https://fixture-cos.invalid/signed?a=b");
      expect(init?.method).toBe("PUT");
      expect(init?.credentials).toBe("omit");
      expect(init?.redirect).toBe("error");
      calls.push("上传");
      logout();
      return new Response(null, { status: 200 });
    },
    { preconnect: oldFetch.preconnect },
  );
  try {
    await login("fixture", "synthetic");
    const gallery = useGilbertImages();
    const session = sessionVersion.value;
    const image = new Blob(["synthetic"], { type: "image/png" });
    await expect(gallery.savePng(image, 160, 120, session)).rejects.toThrow("身份已改变");
    expect(calls).toEqual(["签发", "上传"]);
    expect(gallery.images.value).toEqual([]);
  } finally {
    logout();
    globalThis.fetch = oldFetch;
    axios.defaults.adapter = oldAuthAdapter;
    apiClient.defaults.adapter = oldApiAdapter;
    if (oldWindow) Object.defineProperty(globalThis, "window", oldWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
