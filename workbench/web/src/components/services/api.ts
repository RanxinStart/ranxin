import { createSharedComposable, useDocumentVisibility, useIntervalFn } from "@vueuse/core";
import { ref, shallowRef, watch } from "vue";
import { client, errorMessage } from "@/api";

export interface Project {
  dir: string;
  name: string;
  path: string;
}
export interface Service extends Project {
  project: string;
  kind: "vite" | "python" | "watch";
  port: number;
  busy: boolean;
  manual: boolean;
  state: "starting" | "running" | "stopping" | "missing" | "failed" | "occupied" | "idle";
  instance?: string;
  issue?: string;
  externalId?: string;
  externalName?: string;
}
export type Snapshot = {
  projects: Project[];
  services: Service[];
  events: { at: string; id: string; message: string }[];
};
export const active = (s: Service) => ["starting", "running", "stopping"].includes(s.state);
export const fault = (s: Service) =>
  s.kind !== "watch" &&
  (["missing", "failed", "occupied"].includes(s.state) || (s.state === "running" && !s.busy));
export const kinds = { vite: "Vite", python: "Python", watch: "端口监测" };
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
};
export function status(s: Service) {
  if (s.kind === "watch") return s.busy ? "watch" : "silent";
  return s.state === "running" && !s.busy ? "lost" : s.state;
}
export function message(s: Service) {
  if (s.kind === "watch") return "仅检查回环地址是否监听。不能通过端口确认进程归属。";
  if (s.state === "missing")
    return "未找到符合要求的 Vite 配置或本地依赖。请检查 web 目录及安装状态。";
  if (s.state === "failed") return s.issue || "请检查服务入口、运行环境和依赖。";
  if (s.state === "occupied") return "其他进程正在占用此端口。工作台不会接管或结束该进程。";
  if (status(s) === "lost") return "进程仍处于托管状态，但指定端口未响应。";
  if (active(s)) return "当前工作台持有该进程。退出工作台后将停止服务。";
  return "服务已登记。仅在你选择启动时运行。";
}
export const useServices = createSharedComposable(() => {
  const data = shallowRef<Snapshot>({ projects: [], services: [], events: [] });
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
    const result = await client.post("/services", input, { headers: { "x-ranxin-action": "run" } });
    if (pending) await pending;
    await refresh();
    return result.data;
  }
  return { data, offline, last, refresh, perform };
});
