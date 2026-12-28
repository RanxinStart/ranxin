import { DESKTOP_ORIGIN } from "@shared/ports";
import type { RuntimeVersionReport } from "@shared/runtime-version-types";
import { readonly, ref } from "vue";
import { refreshWorkspaceRuntime } from "./runtimeVersions";

const busy = ref(false);
const message = ref("");
const failed = ref(false);
async function readJson(path: string, options?: RequestInit) {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(options?.method === "POST" ? 30000 : 5000),
  });
  const data = await response.json();
  if (!response.ok) throw Error(typeof data?.error === "string" ? data.error : "工作台请求失败");
  return data;
}
async function readVersion(): Promise<RuntimeVersionReport | null> {
  try {
    return await readJson("/api/runtime-version?fresh=1");
  } catch {
    return null;
  }
}
async function readGateway() {
  try {
    const data = await readJson("/api/desktop/backend-status");
    if (
      data?.restartable !== true ||
      typeof data.available !== "boolean" ||
      typeof data.switching !== "boolean"
    )
      return null;
    return { available: data.available as boolean, switching: data.switching as boolean };
  } catch {
    return null;
  }
}
async function refresh() {
  if (busy.value) return;
  if (!window.confirm("刷新工作台界面？必要时会先更新后端，未保存的页面编辑会丢失。")) return;
  busy.value = true;
  failed.value = false;
  try {
    await refreshWorkspaceRuntime({
      readVersion,
      readGateway,
      desktop: location.origin === DESKTOP_ORIGIN,
      restart: async () => {
        const data = await readJson("/api/desktop/restart-backend", {
          method: "POST",
          headers: { "X-Ranxin-Action": "restart-backend" },
        });
        if (data?.ok !== true) throw Error("后端未切换，未刷新界面。");
      },
      reload: () => window.location.reload(),
      progress: (text) => {
        message.value = text;
      },
    });
  } catch (error) {
    failed.value = true;
    message.value =
      (error instanceof Error ? error.message : "工作台更新失败，请重试。") + " 当前界面已保留。";
  } finally {
    busy.value = false;
  }
}
function dismiss() {
  if (!busy.value) message.value = "";
}

export function useWorkspaceRefresh() {
  return {
    refreshing: readonly(busy),
    refreshMessage: readonly(message),
    refreshFailed: readonly(failed),
    refresh,
    dismiss,
  };
}
