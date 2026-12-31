import type {
  BatchCheck,
  ExternalServicePanel,
  ServiceEnvironment,
} from "@shared/external-service-panel";
import {
  DESKTOP_ORIGIN,
  DESKTOP_PORT,
  DEV_API_ORIGIN,
  DEV_API_PORT,
  DEV_UI_ORIGIN,
  DEV_UI_PORT,
} from "@shared/ports";
import { createSharedComposable, useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { ref, shallowRef, watch } from "vue";
import { client, errorMessage } from "@/api";

// AI 请求指向当前工作台实例的 API，不能把开发端操作发给日常实例，反之亦然。
export function withDesktopEndpoint(text: string, origin = window.location.origin): string {
  if (origin === DESKTOP_ORIGIN || origin === `http://localhost:${DESKTOP_PORT}`)
    return `WORKBENCH_PORT=${DESKTOP_PORT}\n${text}`;
  if (
    origin === DEV_UI_ORIGIN ||
    origin === DEV_API_ORIGIN ||
    origin === `http://localhost:${DEV_UI_PORT}` ||
    origin === `http://localhost:${DEV_API_PORT}`
  )
    return `WORKBENCH_PORT=${DEV_API_PORT}\n${text}`;
  return text;
}

export function managementRequest(action: string, repositoryRoot: string): string {
  if (!action) return "";
  const rules = "规则：workbench/AI-MANAGEMENT.md";
  return [repositoryRoot ? `仓库：${repositoryRoot}` : "", rules, action]
    .filter(Boolean)
    .join("\n");
}

export interface Project {
  dir: string;
  name: string;
  path: string;
}
export interface Probe {
  id: string;
  label: string;
  url: string;
  ok: boolean;
  status: number | null;
}
export interface Service extends Project {
  managedExternally?: boolean;
  probes?: Probe[];
  panel?: ExternalServicePanel;
  panelIssue?: string;

  batchCheck?: BatchCheck;
  logs?: { label: string; path: string }[];
  canStart?: boolean;
  canRestart?: boolean;
  canStop?: boolean;
  withBatch?: boolean;
  project: string;
  kind: "vite" | "python" | "bun" | "watch" | "lifecycle" | "health";
  port: number;
  busy: boolean;
  manual: boolean;
  state: "starting" | "running" | "stopping" | "missing" | "failed" | "occupied" | "idle";
  instance?: string;
  issue?: string;
  externalId?: string;
  externalName?: string;
}

export function serviceEditRequest(service: Service): string {
  const scope = service.project
    ? `仓内项目：${service.project}。请核对项目规则和服务入口。`
    : `外部项目：${service.externalName ?? service.name}。请仅核对指定目录内的项目规则和服务入口，保留现有外部分组和归属。`;
  const source = service.manual
    ? "请核对并修改这条按需登记，避免重复登记。"
    : "请核对自动发现的项目配置和服务入口，在原有配置上修改，避免重复登记。";

  return [
    "请帮我修改这项服务的启动配置，让我能在工作台点击「启动」来运行它。",
    scope,
    `服务：${service.name}（ID：${service.dir}）`,
    `目录：${service.path}`,
    `当前运行类型：${service.kind}，当前端口：${service.port}`,
    source,
    service.state === "occupied"
      ? "当前端口已被其他进程占用。请核对冲突并给出可用方案，保留占用端口的进程。"
      : "",
    "完成后请核对工作台里的启动入口，告诉我如何启动；如果当前只能监测，请说明要让工作台启动还缺什么。",
    "修改内容：",
  ]
    .filter(Boolean)
    .join("\n");
}

export type Snapshot = {
  repositoryRoot: string;
  projects: Project[];
  services: Service[];
  events: { at: string; id: string; message: string }[];
};
export const monitoring = (s: Service) => s.kind === "watch" || s.kind === "health";
export const active = (s: Service) =>
  !monitoring(s) && ["starting", "running", "stopping"].includes(s.state);
export const managedHere = (s: Service) =>
  active(s) && !s.managedExternally && s.kind !== "lifecycle";
export function probeUrl(probe: Pick<Probe, "url">) {
  try {
    const url = new URL(probe.url);
    if (
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {}
  return "";
}
export function ports(s: Service) {
  if (!s.probes?.length) return String(s.port);
  return (
    [
      ...new Set(
        s.probes.flatMap((p) => {
          const url = probeUrl(p);
          return url ? [new URL(url).port || "80"] : [];
        }),
      ),
    ].join(" · ") || String(s.port)
  );
}
export function probeSummary(s: Service) {
  return s.probes?.length ? s.probes.filter((p) => p.ok).length + "/" + s.probes.length : "—";
}

export const fault = (s: Service) =>
  s.kind !== "watch" &&
  (["missing", "failed", "occupied"].includes(s.state) ||
    (s.state === "running" && (s.probes?.length ? s.probes.some((p) => !p.ok) : !s.busy)));
export const kinds = {
  vite: "Vite",
  python: "Python",
  bun: "Bun",
  watch: "端口监测",
  lifecycle: "项目脚本",
  health: "HTTP 监测",
};
export const labels = {
  running: "运行中",
  idle: "未启动",
  missing: "缺少依赖",
  failed: "异常退出",
  occupied: "端口占用",
  starting: "启动中",
  stopping: "停止中",
  watch: "已监听",
  silent: "未监听",
  lost: "失去监听",
  healthy: "健康",
  unhealthy: "检查异常",
  partial: "部分可用",
};
export function status(s: Service) {
  if (s.kind === "health") return s.probes?.[0]?.ok ? "healthy" : "unhealthy";
  if (s.kind === "lifecycle") {
    if (
      ["running", "failed"].includes(s.state) &&
      s.probes?.some((p) => p.ok) &&
      s.probes.some((p) => !p.ok)
    )
      return "partial";
    if (s.state === "running" && s.probes?.some((p) => !p.ok)) return "unhealthy";
    return s.state;
  }
  if (s.kind === "watch") return s.busy ? "watch" : "silent";
  return s.state === "running" && !s.busy ? "lost" : s.state;
}
export function message(s: Service) {
  if (s.kind === "health") return s.issue || "仅监测 HTTP 响应，不会启动、停止或接管进程。";
  if (s.kind === "lifecycle")
    return s.issue || "启停由项目脚本统一处理。关闭工作台或全部停止不会结束这套服务。";
  if (s.kind === "watch") return "仅检查回环地址是否监听。不能通过端口确认进程归属。";
  if (s.state === "missing")
    return "未找到符合要求的 Vite 配置或本地依赖。请检查 web 目录及安装状态。";
  if (s.state === "failed") return s.issue || "请检查服务入口、运行环境和依赖。";
  if (s.state === "occupied") return "其他进程正在占用此端口。工作台不会接管或结束该进程。";
  if (status(s) === "lost") return "进程仍处于托管状态，但指定端口未响应。";
  if (active(s)) return "当前工作台持有该进程。退出工作台后将停止服务。";
  return "服务已登记。仅在你选择启动时运行。";
}
export async function fetchEnvironments(id: string, signal?: AbortSignal) {
  return (
    await client.get<ServiceEnvironment[]>("/services/environment", {
      params: { id },
      signal,
      headers: { "x-ranxin-view": "environment" },
    })
  ).data;
}

export const useServices = createSharedComposable(() => {
  const data = shallowRef<Snapshot>({ repositoryRoot: "", projects: [], services: [], events: [] });
  const offline = ref(""),
    last = ref("");
  const visibility = useDocumentVisibility();
  let pending: Promise<void> | undefined;
  function refresh() {
    if (!pending)
      pending = client
        .get<Snapshot>("/services", { timeout: 8000 })
        .then(({ data: result }) => {
          data.value = { ...result, events: result.events ?? [] };
          last.value = new Date().toLocaleTimeString("zh-CN", { hour12: false });
          offline.value = "";
        })
        .catch((e) => {
          offline.value = errorMessage(e);
        })
        .finally(() => {
          pending = undefined;
        });
    return pending;
  }
  function poll() {
    if (visibility.value === "visible") void refresh();
  }
  useIntervalFn(poll, 4000);
  watch(visibility, poll, { immediate: true });
  async function perform(input: Record<string, unknown>) {
    const result = await client.post("/services", input, {
      timeout: 120000,
      headers: { "x-ranxin-action": "run" },
    });
    if (pending) await pending;
    await refresh();
    return result.data;
  }
  return { data, offline, last, refresh, perform };
});
