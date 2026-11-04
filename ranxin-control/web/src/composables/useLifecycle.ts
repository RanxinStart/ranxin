import { useIntervalFn } from "@vueuse/core";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { getLifecycleEvents, getProjects, runLifecycleAction } from "@/api";
import type { LifecycleEventDto } from "@/types/lifecycle";
import type { ProjectSummaryDto } from "@/types/project";

export function useLifecycle() {
  /** 生命周期事件 */

  const route = useRoute();

  const projects = ref<ProjectSummaryDto[]>([]);

  const selectedId = ref<number | null>(null);

  const events = ref<LifecycleEventDto[]>([]);

  const loading = ref(false);

  const acting = ref(false);

  const error = ref("");

  const success = ref("");

  const selectedEventId = ref<number | null>(null);

  const actionLabels: Record<"start" | "stop" | "restart" | "build", string> = {
    start: "启动",
    stop: "停止",
    restart: "重启",
    build: "构建",
  };

  const actionDialogOpen = ref(false);

  const pendingAction = ref<"start" | "stop" | "restart" | "build" | null>(null);

  const actionMessage = computed(() =>
    pendingAction.value ? `确定要${actionLabels[pendingAction.value]}该项目吗？` : "",
  );

  const actionConfirmText = computed(() =>
    pendingAction.value ? actionLabels[pendingAction.value] : "确认",
  );

  const { resume: startPolling } = useIntervalFn(
    () => {
      if (selectedId.value) {
        void loadEvents();
        void loadProjects(true);
      }
    },
    3000,
    { immediate: false },
  );

  /** 当前选中的项目 */
  const selectedProject = computed(() => {
    return projects.value.find((p) => p.id === selectedId.value) || null;
  });

  /** 加载项目列表 */
  async function loadProjects(silent = false) {
    loading.value = true;
    if (!silent) error.value = "";
    try {
      const res = await getProjects();
      projects.value = res.data;
    } catch (e) {
      if (!silent) error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      loading.value = false;
    }
  }

  function applyInitialSelection() {
    const queryProject = route.query.project;
    if (queryProject) {
      const id = Number(queryProject);
      const found = projects.value.find((p) => p.id === id);
      if (found) {
        selectedId.value = id;
        return;
      }
    }
    if (!selectedId.value && projects.value.length > 0) {
      selectedId.value = projects.value[0]?.id ?? null;
    }
  }

  /** 加载生命周期事件 */
  async function loadEvents() {
    if (!selectedId.value) return;
    try {
      const res = await getLifecycleEvents(selectedId.value);
      events.value = res.data;
      // 首次加载默认展开最新一条事件
      if (selectedEventId.value === null && events.value.length > 0) {
        selectedEventId.value = events.value[0]?.id ?? null;
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    }
  }

  function askAction(action: "start" | "stop" | "restart" | "build") {
    pendingAction.value = action;
    actionDialogOpen.value = true;
  }

  async function runAction() {
    const action = pendingAction.value;
    if (!action || !selectedId.value || acting.value) return;

    acting.value = true;
    error.value = "";
    success.value = "";
    try {
      await runLifecycleAction(selectedId.value, action);
      success.value = `已触发${actionLabels[action]}操作`;
      loadEvents();
      loadProjects(true);
    } catch (e) {
      error.value = e instanceof Error ? e.message : "请求失败";
    } finally {
      acting.value = false;
      actionDialogOpen.value = false;
      pendingAction.value = null;
    }
  }

  /** 项目状态样式 */
  function statusClass(status: string) {
    switch (status) {
      case "online":
        return "text-rx-success bg-rx-success-muted border-rx-success/30";
      case "offline":
        return "text-rx-warning bg-rx-warning-muted border-rx-warning/30";
      case "deprecated":
        return "text-rx-text-tertiary bg-rx-panel-elevated border-rx-border";
      default:
        return "text-rx-primary bg-rx-primary-muted border-rx-primary/30";
    }
  }

  /** 项目状态显示文本 */
  function statusLabel(status: string) {
    const map: Record<string, string> = {
      draft: "草稿",
      registered: "已注册",
      online: "在线",
      offline: "离线",
      deprecated: "已废弃",
    };
    return map[status] || status;
  }

  /** 事件动作显示文本 */
  function actionLabel(action: string) {
    const map: Record<string, string> = {
      start: "START",
      stop: "STOP",
      restart: "RESTART",
      build: "BUILD",
      health_check: "HEALTH",
    };
    return map[action] || action.toUpperCase();
  }

  /** 事件状态样式 */
  function eventStatusStyle(status: string) {
    switch (status) {
      case "success":
        return {
          text: "text-rx-success",
          bg: "bg-rx-success-muted",
          border: "border-rx-success/30",
        };
      case "failed":
        return { text: "text-rx-danger", bg: "bg-rx-danger-muted", border: "border-rx-danger/30" };
      default:
        return {
          text: "text-rx-warning",
          bg: "bg-rx-warning-muted",
          border: "border-rx-warning/30",
        };
    }
  }

  /** 事件状态显示文本 */
  function eventStatusLabel(status: string) {
    const map: Record<string, string> = { success: "成功", failed: "失败", pending: "执行中" };
    return map[status] || status;
  }

  /** 格式化时间 */
  function formatTime(iso: string | null) {
    if (!iso) return "-";
    const d = new Date(iso);
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}:${d.getSeconds().toString().padStart(2, "0")}`;
  }

  /** 计算用时 */
  function formatDuration(event: LifecycleEventDto) {
    if (event.status === "pending") return null;
    const start = new Date(event.created_at).getTime();
    const end = new Date(event.updated_at).getTime();
    const ms = end - start;
    if (ms < 0 || Number.isNaN(ms)) return null;
    if (ms < 1000) return `${ms}ms`;
    const s = Math.floor(ms / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rs = s % 60;
    if (m < 60) return `${m}m${rs}s`;
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h}h${rm}m`;
  }

  /** 判断事件是否展开 */
  function isEventOpen(id: number) {
    return selectedEventId.value === id;
  }

  /** 切换事件展开状态（互斥：同时只展开一个） */
  function syncEvent(id: number, event: Event) {
    if (!(event.currentTarget instanceof HTMLDetailsElement)) return;
    if (event.currentTarget.open) selectedEventId.value = id;
    else if (selectedEventId.value === id) selectedEventId.value = null;
  }

  watch(selectedId, () => {
    selectedEventId.value = null;
    loadEvents();
    startPolling();
  });

  onMounted(() => {
    loadProjects().then(() => {
      applyInitialSelection();
      loadEvents();
      startPolling();
    });
  });
  return {
    projects,
    selectedId,
    loading,
    acting,
    success,
    selectedProject,
    askAction,
    statusClass,
    statusLabel,
    events,
    actionLabel,
    eventStatusStyle,
    eventStatusLabel,
    formatTime,
    formatDuration,
    isEventOpen,
    syncEvent,
    error,
    actionDialogOpen,
    actionMessage,
    actionConfirmText,
    runAction,
  };
}
