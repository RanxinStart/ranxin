import { LOCAL_MODELS, type LocalModelStatus } from "@shared/local-models";
import { DESKTOP_ORIGIN } from "@shared/ports";
import type { RuntimeVersionReport } from "@shared/runtime-version-types";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { markRaw, readonly, ref } from "vue";
import { managedHere, type Snapshot } from "@/components/services/api";
import RefreshBlockersDialog from "@/popup/service/RefreshBlockersDialog.vue";
import {
  RefreshCancelled,
  RestartBlocked,
  type RestartBlockers,
  type RestartService,
  restartWithServiceRecovery,
} from "./restartServices";
import { refreshWorkspaceRuntime } from "./runtimeVersions";

const busy = ref(false);
const message = ref("");
const failed = ref(false);
class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
async function readJson(path: string, options?: RequestInit, timeout?: number) {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(timeout ?? (options?.method === "POST" ? 30000 : 8000)),
  });
  const data = await response.json();
  if (!response.ok)
    throw new RequestError(
      response.status,
      typeof data?.error === "string" ? data.error : "工作台请求失败",
    );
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
async function restartBackend() {
  try {
    const data = await readJson("/api/desktop/restart-backend", {
      method: "POST",
      headers: { "X-Ranxin-Action": "restart-backend" },
    });
    if (data?.ok !== true) throw Error("后端未切换，未刷新界面。");
  } catch (error) {
    if (
      error instanceof RequestError &&
      error.status === 409 &&
      error.message === "有脚本、托管服务、文件传输或写操作在进行，未重启"
    ) {
      throw new RestartBlocked(error.message);
    }
    throw error;
  }
}

async function readBlockers(): Promise<RestartBlockers> {
  const [snapshot, models]: [Snapshot, { root: string; models: LocalModelStatus[] } | null] =
    await Promise.all([
      readJson("/api/services"),
      readJson("/api/local-models").catch((error) => {
        if (error instanceof RequestError && error.status === 404) return null;
        throw error;
      }),
    ]);
  const services: RestartService[] = [];
  const legacyModels: string[] = [];
  for (const row of snapshot.services.filter(managedHere)) {
    if (!row.instance) throw Error("无法确认托管服务实例，请在本地服务 App 中核对。");
    services.push({ id: row.dir, name: row.name, instance: row.instance, kind: "development" });
  }
  for (const model of models?.models ?? []) {
    const entry = LOCAL_MODELS.find((item) => item.id === model.id);
    if (!entry) continue;
    const service = model.service;
    if (!service) continue;
    if (service.instance && models?.root) {
      services.push({
        id: model.id,
        name: entry.name,
        kind: "model",
        instance: service.instance,
        root: models.root,
      });
    } else if (["starting", "ready", "stopping"].includes(service.state)) {
      legacyModels.push(entry.name);
    }
  }
  return { services, legacyModels };
}

async function stopServices(services: RestartService[]) {
  const instances = services
    .filter((service) => service.kind === "development")
    .map((service) => service.instance);
  if (instances.length) {
    const result = await readJson("/api/services", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ranxin-Action": "run" },
      body: JSON.stringify({ action: "stopAll", instances }),
    });
    if (result?.ok !== true) throw Error("托管服务未确认关闭。");
  }
  for (const service of services.filter((item) => item.kind === "model")) {
    await readJson("/api/local-models", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Ranxin-Action": "local-models" },
      body: JSON.stringify({ root: service.root, stop: service.id, instance: service.instance }),
    });
  }
}

async function refresh() {
  if (busy.value) return;
  busy.value = true;
  failed.value = false;
  try {
    await refreshWorkspaceRuntime({
      readVersion,
      readGateway,
      desktop: location.origin === DESKTOP_ORIGIN,
      restart: () =>
        restartWithServiceRecovery({
          restart: restartBackend,
          read: readBlockers,
          confirm: async (blockers) => {
            message.value = "";
            try {
              return (
                (await useFunctionComponent({
                  component: markRaw(RefreshBlockersDialog),
                  props: { blockers },
                })) === true
              );
            } catch {
              return false;
            }
          },
          stop: stopServices,
          progress: (text) => {
            message.value = text;
          },
          sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          now: Date.now,
        }),
      build: async () => {
        const data = await readJson(
          "/api/desktop/build-frontend",
          { method: "POST", headers: { "X-Ranxin-Action": "build-frontend" } },
          150000,
        );
        if (data?.ok !== true) throw Error("前端没有构建成功，未刷新界面。");
      },
      reload: () => window.location.reload(),
      progress: (text) => {
        message.value = text;
      },
    });
  } catch (error) {
    if (error instanceof RefreshCancelled) {
      message.value = "";
      return;
    }
    failed.value = true;
    message.value = `${error instanceof Error ? error.message : "工作台更新失败，请重试。"} 当前界面已保留。`;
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
