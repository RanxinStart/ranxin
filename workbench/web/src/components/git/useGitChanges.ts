import { Files, GitBranch, Network } from "@lucide/vue";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage, fetchMap } from "@/api";
import {
  architectureDelta,
  type Change,
  type Delta,
  type History,
  historyOf,
  type Selection,
} from "@/apiWorkspace";
import type { MapNode } from "@/types/map";

export function useGitChanges(normalizeProject: (path: string) => string) {
  type GitSection = "files" | "history" | "architecture";
  const route = useRoute();
  const router = useRouter();
  const section = ref<GitSection>("files");
  const compareOpen = ref(false);
  const loadedAt = ref("");
  const delta = ref<Delta>();
  const deltaError = ref("");
  const projectError = ref("");
  const projects = ref<MapNode[]>([]);
  const data = ref<History>();
  const base = ref("");
  const head = ref("");
  const project = ref("");
  const area = ref("all");
  const selection = ref<Selection & { area: string }>({ area: "all" });
  const error = ref("");
  const loading = ref(false);
  const current = ref<Change>();
  const hasComparison = ref(false);
  const detailMode = ref<"diff" | "history">("history");
  let returnFocus: HTMLElement | undefined;

  const sections = computed(() => [
    { value: "files", label: "变更文件", icon: Files },
    { value: "history", label: "分支与历史", icon: GitBranch },
    ...(data.value?.local === false
      ? [{ value: "architecture", label: "架构变化", icon: Network }]
      : []),
  ]);
  const scope = computed(() => {
    if (!data.value) return "";
    if (!data.value.local) return data.value.revisions.map((r) => r.slice(0, 7)).join(" → ");
    if (selection.value.area === "index") return "已暂存 · 相对 HEAD";
    if (selection.value.area === "worktree") return "未暂存 · 相对暂存区";
    return "工作区及暂存区";
  });
  const revisions = computed(() =>
    [
      ...new Set(
        [
          "HEAD",
          ...(data.value?.branches ?? []),
          ...(data.value?.commits.map((c) => c.id) ?? []),
          base.value,
          head.value,
        ].filter(Boolean),
      ),
    ].map((value) => ({ value, label: value })),
  );
  let sequence = 0;
  function open(change: Change, available: boolean, focus?: HTMLElement) {
    returnFocus = focus;
    section.value = "files";
    current.value = change;
    hasComparison.value = available;
  }
  function openFromTree(change: Change, mode: "diff" | "history") {
    detailMode.value = mode;
    const focus = document.activeElement;
    open(change, true, focus instanceof HTMLElement ? focus : undefined);
  }
  function closeDiff() {
    current.value = undefined;
    const focus = returnFocus;
    returnFocus = undefined;
    void nextTick(() => focus?.focus());
  }
  function changeSection(value: string) {
    if (value !== "files" && value !== "history" && value !== "architecture") return;
    if (value !== section.value) closeDiff();
    section.value = value;
  }
  function pickRevision(value: string, target: "base" | "head") {
    if (target === "base") base.value = value;
    else head.value = value;
    compareOpen.value = true;
  }
  async function load() {
    const id = ++sequence;
    delta.value = undefined;
    deltaError.value = "";
    loading.value = true;
    error.value = "";
    current.value = undefined;
    detailMode.value = "history";
    returnFocus = undefined;
    base.value = String(route.query.base ?? "");
    head.value = String(route.query.head ?? "");
    project.value = normalizeProject(String(route.query.project ?? ""));
    compareOpen.value = !!base.value;
    section.value = "files";
    area.value = base.value ? "all" : String(route.query.area ?? "all");
    selection.value = {
      base: base.value,
      head: head.value,
      project: project.value,
      area: area.value,
    };
    try {
      const result = await historyOf(selection.value);
      if (id !== sequence) return;
      data.value = result;
      loadedAt.value = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      const [from, to] = result.revisions;
      if (!result.local) {
        if (from && to)
          void architectureDelta(from, to)
            .then((d) => {
              if (id === sequence) delta.value = d;
            })
            .catch((e: unknown) => {
              if (id === sequence) deltaError.value = errorMessage(e);
            });
        else deltaError.value = "无法确定比较的起点和终点。";
      }
      const requested = result.files.find((f) => f.path === route.query.file);
      const historyPath = route.query.history;
      if (typeof historyPath === "string" && historyPath)
        open({ path: historyPath, status: "" }, false);
      else if (requested) open(requested, true);
    } catch (e) {
      if (id === sequence) {
        error.value = errorMessage(e);
        loadedAt.value = "";
        data.value = undefined;
      }
    } finally {
      if (id === sequence) loading.value = false;
    }
  }
  function compare(a = "", b = "", scope = "all") {
    void router
      .push({
        path: "/git",
        query: {
          base: a || undefined,
          head: a ? b || "HEAD" : undefined,
          project: project.value || undefined,
          area: a || scope === "all" ? undefined : scope,
        },
      })
      .then((failure) => {
        if (failure) void load();
      });
  }
  watch(() => route.fullPath, load, { immediate: true });
  onMounted(async () => {
    try {
      projects.value = (await fetchMap()).nodes;
    } catch (e) {
      projectError.value = errorMessage(e);
    }
  });
  return {
    route,
    section,
    compareOpen,
    loadedAt,
    delta,
    deltaError,
    projectError,
    projects,
    data,
    base,
    head,
    project,
    area,
    selection,
    error,
    loading,
    current,
    hasComparison,
    detailMode,
    sections,
    scope,
    revisions,
    openFromTree,
    closeDiff,
    changeSection,
    pickRevision,
    load,
    compare,
  };
}
