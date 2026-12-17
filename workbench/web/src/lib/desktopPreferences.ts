import { DESKTOP_ORIGIN } from "@shared/ports";
import {
  isPreferenceValue,
  type PreferenceKey,
  type PreferencePatch,
  preferenceKeys,
} from "@shared/preferences";
import { type StorageLike, type UseStorageOptions, useStorage } from "@vueuse/core";

const endpoint = "/api/desktop/preferences";
const outboxKey = "ranxin:v5:desktop:preference-outbox:1";

let profile: StorageLike | undefined;

function localGet(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function localSet(key: string, value: string | null) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式下仍可从用户文件恢复，当前窗口使用内存副本。
  }
}

function decode(input: unknown, acceptNull: boolean): PreferencePatch {
  const result: PreferencePatch = {};
  if (!input || typeof input !== "object" || Array.isArray(input)) return result;
  for (const key of preferenceKeys) {
    const value: unknown = Reflect.get(input, key);
    if (isPreferenceValue(key, value) || (acceptNull && value === null)) result[key] = value;
  }
  return result;
}

function pendingWrites() {
  try {
    return decode(JSON.parse(localGet(outboxKey) ?? "{}"), true);
  } catch {
    return {};
  }
}

async function request(init: RequestInit) {
  const headers = new Headers(init.headers);
  headers.set("x-ranxin-preferences", "1");
  const response = await fetch(endpoint, {
    ...init,
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error("读取或保存工作台偏好失败");
  return response;
}

export async function prepareDesktopPreferences() {
  if (
    window.top !== window ||
    location.origin !== DESKTOP_ORIGIN ||
    !(window as Window & { __TAURI__?: unknown }).__TAURI__
  )
    return;

  const dirty: PreferencePatch = pendingWrites();
  let saved: PreferencePatch | undefined;
  try {
    const result: unknown = await (await request({ method: "GET" })).json();
    if (result && typeof result === "object" && "preferences" in result)
      saved = decode(result.preferences, false);
  } catch {
    // 不因偏好文件暂不可用而阻止打开工作台，也不拿默认值覆盖现有文件。
  }

  const cache = new Map<string, string>();
  for (const key of preferenceKeys) {
    const local = localGet(key);
    if (saved && !(key in saved) && !(key in dirty) && isPreferenceValue(key, local)) {
      dirty[key] = local;
    }
    const value = key in dirty ? dirty[key] : (saved?.[key] ?? local);
    if (isPreferenceValue(key, value)) cache.set(key, value);
    if (saved || key in dirty) localSet(key, cache.get(key) ?? null);
  }

  function checkpoint() {
    localSet(outboxKey, Object.keys(dirty).length ? JSON.stringify(dirty) : null);
  }

  let pending = false;
  async function flush() {
    if (pending || !Object.keys(dirty).length) return;
    const patch = { ...dirty };
    pending = true;
    let succeeded = false;
    try {
      await request({
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preferences: patch }),
        keepalive: true,
      });
      for (const key of preferenceKeys) {
        if (key in patch && dirty[key] === patch[key]) delete dirty[key];
      }
      checkpoint();
      succeeded = true;
    } catch {
      // 重开或重新激活窗口时补写，不重复请求打满服务。
    } finally {
      pending = false;
    }
    if (succeeded) void flush();
  }

  function update(key: string, value: string | null) {
    const preference = preferenceKeys.find((known) => known === key);
    if (!preference || (value !== null && !isPreferenceValue(preference, value))) return;
    if ((cache.get(key) ?? null) === value) return;
    if (value === null) cache.delete(key);
    else cache.set(key, value);
    localSet(key, value);
    dirty[preference] = value;
    checkpoint();
    void flush();
  }

  profile = {
    getItem: (key) => cache.get(key) ?? null,
    setItem: update,
    removeItem: (key) => update(key, null),
  };
  checkpoint();
  window.addEventListener("focus", () => void flush());
  window.addEventListener("online", () => void flush());
  void flush();
}

export function usePreference<T>(
  key: PreferenceKey,
  fallback: T,
  options: UseStorageOptions<T> = {},
) {
  return useStorage<T>(key, fallback, profile, { ...options, writeDefaults: false });
}
