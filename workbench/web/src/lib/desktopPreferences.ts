import { DESKTOP_ORIGIN } from "@shared/ports";
import {
  isPreferenceKey,
  isPreferenceValue,
  type PreferenceKey,
  type PreferencePatch,
  preferenceKeys,
} from "@shared/preferences";
import { type StorageLike, type UseStorageOptions, useStorage } from "@vueuse/core";
import { ref } from "vue";
import { defaultSaveOptions } from "@/lib/yandeSave";

const endpoint = "/api/desktop/preferences";
const outboxKey = "ranxin:v5:desktop:preference-outbox:1";
export const preferenceSyncIssue = ref("");
let profile: StorageLike | undefined;
let retry = () => {};
export function retryPreferenceSync() {
  retry();
}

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
    return true;
  } catch {
    return false;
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
  const fallback = { writer: crypto.randomUUID(), ordinal: 0, dirty: {} as PreferencePatch };
  try {
    const raw = JSON.parse(localGet(outboxKey) ?? "{}");
    if (
      raw &&
      typeof raw === "object" &&
      typeof raw.writer === "string" &&
      /^[0-9a-f-]{36}$/.test(raw.writer) &&
      Number.isSafeInteger(raw.ordinal) &&
      raw.ordinal >= 0
    ) {
      return {
        writer: raw.writer as string,
        ordinal: raw.ordinal as number,
        dirty: decode(raw.dirty, true),
      };
    }
    // 旧版本的 outbox 只记录用户尚未收到确认的修改，区别于普通缓存。
    return { ...fallback, dirty: decode(raw, true) };
  } catch {
    return fallback;
  }
}

async function request(init: RequestInit): Promise<PreferencePatch> {
  const headers = new Headers(init.headers);
  headers.set("x-ranxin-preferences", "1");
  const response = await fetch(endpoint, {
    ...init,
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error("读取或保存工作台偏好失败");
  const result: unknown = await response.json();
  if (
    !result ||
    typeof result !== "object" ||
    !("preferences" in result) ||
    !result.preferences ||
    typeof result.preferences !== "object" ||
    Array.isArray(result.preferences)
  )
    throw new Error("偏好接口返回异常");
  return decode(result.preferences, false);
}

export async function prepareDesktopPreferences() {
  if (
    window.top !== window ||
    location.origin !== DESKTOP_ORIGIN ||
    !(window as Window & { __TAURI__?: unknown }).__TAURI__
  )
    return;

  const state = pendingWrites();
  const dirty = state.dirty;
  const legacy: PreferencePatch = {};
  const cache = new Map<string, string>();
  for (const key of preferenceKeys) {
    let local = localGet(key);
    if (key === "ranxin:yande:save:v1" && local && !isPreferenceValue(key, local)) {
      try {
        const old: unknown = JSON.parse(local);
        if (
          old &&
          typeof old === "object" &&
          !Array.isArray(old) &&
          Object.keys(old).every((name) => Object.hasOwn(defaultSaveOptions, name))
        )
          local = JSON.stringify({ ...defaultSaveOptions, ...old });
      } catch {}
    }
    if (isPreferenceValue(key, local)) legacy[key] = local;
    const value = key in dirty ? dirty[key] : legacy[key];
    if (isPreferenceValue(key, value)) cache.set(key, value);
  }
  function checkpoint() {
    return localSet(outboxKey, JSON.stringify(state));
  }

  const setCache = (key: PreferenceKey, value: string | null, notify: boolean) => {
    const oldValue = cache.get(key) ?? null;
    if (value === null) cache.delete(key);
    else cache.set(key, value);
    const oldLocal = localGet(key);
    if (value !== null || !oldLocal || isPreferenceValue(key, oldLocal) || key in dirty)
      localSet(key, value);
    if (notify && value !== oldValue)
      window.dispatchEvent(
        new CustomEvent("vueuse-storage", {
          detail: { storageArea: profile, key, oldValue, newValue: value },
        }),
      );
  };
  function apply(saved: PreferencePatch) {
    for (const key of preferenceKeys) {
      if (key in dirty) continue;
      setCache(key, saved[key] ?? null, true);
    }
  }

  let hydrated = false,
    active = false,
    disposed = false,
    delay = 1000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stopTimer() {
    if (timer) clearTimeout(timer);
    timer = undefined;
  }
  function schedule() {
    if (disposed || timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      void sync();
    }, delay);
    delay = Math.min(30_000, delay * 2);
  }
  function send(
    preferences: PreferencePatch,
    options: { writer: string; ordinal: number } | { importMissing: true },
  ) {
    return request({
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ preferences, ...options }),
      keepalive: true,
    });
  }

  async function sync(refresh = false) {
    if (active || disposed) return;
    active = true;
    stopTimer();
    let failed = false;
    try {
      if (!hydrated) {
        let saved = await request({ method: "GET" });
        const missing: PreferencePatch = {};
        for (const key of preferenceKeys) {
          if (!(key in saved) && !(key in dirty) && legacy[key] !== undefined)
            missing[key] = legacy[key];
        }
        if (Object.keys(missing).length) saved = await send(missing, { importMissing: true });
        if (disposed) return;
        hydrated = true;
        apply(saved);
      } else if (refresh && !Object.keys(dirty).length) {
        const saved = await request({ method: "GET" });
        if (disposed) return;
        apply(saved);
      }
      if (Object.keys(dirty).length) {
        const patch = { ...dirty };
        // Reload or HMR can leave an older request in flight. The DB ignores older per-key ordinals.
        if (state.ordinal === 0) state.ordinal = 1;
        checkpoint();
        const saved = await send(patch, { writer: state.writer, ordinal: state.ordinal });
        if (disposed) return;
        for (const key of preferenceKeys) {
          if (key in patch && dirty[key] === patch[key]) delete dirty[key];
        }
        checkpoint();
        apply(saved);
      }
      delay = 1000;
      preferenceSyncIssue.value = "";
    } catch {
      failed = true;
      preferenceSyncIssue.value = Object.keys(dirty).length
        ? "设置尚未写入数据库，正在重试。请勿清除本机缓存。"
        : "暂时无法读取设置数据库，当前显示上次本机设置，正在重试。";
      schedule();
    } finally {
      active = false;
      if (!failed && Object.keys(dirty).length && !disposed) void sync();
    }
  }

  function update(key: string, value: string | null) {
    if (!isPreferenceKey(key) || (value !== null && !isPreferenceValue(key, value))) {
      preferenceSyncIssue.value = "设置内容超出允许范围，未保存。";
      return;
    }
    if ((cache.get(key) ?? null) === value) return;
    dirty[key] = value;
    state.ordinal++;
    if (!checkpoint()) preferenceSyncIssue.value = "本机临时保存不可用，设置确认前请勿关闭。";
    setCache(key, value, false);
    void sync();
  }

  profile = {
    getItem: (key) => cache.get(key) ?? null,
    setItem: update,
    removeItem: (key) => update(key, null),
  };
  checkpoint();
  retry = () => {
    stopTimer();
    void sync(true);
  };
  const onWake = () => {
    if (document.visibilityState === "visible") retry();
  };
  window.addEventListener("focus", onWake);
  window.addEventListener("online", onWake);
  document.addEventListener("visibilitychange", onWake);
  import.meta.hot?.dispose(() => {
    disposed = true;
    stopTimer();
    window.removeEventListener("focus", onWake);
    window.removeEventListener("online", onWake);
    document.removeEventListener("visibilitychange", onWake);
  });
  await sync();
}

export function usePreference<T>(
  key: PreferenceKey,
  fallback: T,
  options: UseStorageOptions<T> = {},
) {
  // Persist the pending edit before a same-turn refresh or HMR can discard the reactive state.
  return useStorage<T>(key, fallback, profile, { ...options, flush: "sync", writeDefaults: false });
}
