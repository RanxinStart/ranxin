<script setup lang="ts">
import {
  ArrowLeft,
  GitBranch,
  LayoutGrid,
  List,
  Network,
  PanelRight,
  RefreshCw,
  Search,
} from "@lucide/vue";
import type { Entry, Registry } from "@shared/registry";
import { useIntervalFn, useTimeoutFn } from "@vueuse/core";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, type Ref, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage, fetchMap } from "@/api";
import { loadRegistry } from "@/apiRegistry";
import { type History, historyOf } from "@/apiWorkspace";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { directoryState } from "@/components/project/directoryState";
import ProjectActivity from "@/components/project/ProjectActivity.vue";
import ProjectDirectory from "@/components/project/ProjectDirectory.vue";
import { managementRequest, useServices, withDesktopEndpoint } from "@/components/services/api";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { copyText } from "@/lib/copyText";
import { usePreference } from "@/lib/desktopPreferences";
import { type ProjectAction, projectInstruction } from "@/lib/projectInstructions";
import { combinedDirectory, projectFilters } from "@/lib/projectNavigation";
import { renderPrompt } from "@/lib/promptTemplates";
import type { ProjectMap } from "@/types/map";
import RegistryView from "@/views/RegistryView.vue";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const route = useRoute(),
  router = useRouter();
const windowActive = inject<Ref<boolean>>("v5WindowActive", ref(true));
const grid = usePreference("ranxin:v5:overview:grid", false);
const activity = ref(false);
const viewport = ref<HTMLElement>();
const previous = directoryState;
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref<ProjectMap>());
const catalog = ref<Registry>();
const log = ref<History>(),
  error = ref(""),
  q = ref(previous.query ?? "");
const tag = ref(previous.tag ?? "全部");
const savedStars = usePreference<string[]>("ranxin:stars", []);
const stars = computed({
  get: () => [
    ...new Set(
      (Array.isArray(savedStars.value) ? savedStars.value : [])
        .filter((dir) => typeof dir === "string")
        .map((dir) => canonicalPath(dir)),
    ),
  ],
  set: (value) => {
    savedStars.value = value;
  },
});
const { data: services } = useServices();
const repositoryRoot = computed(() => services.value.repositoryRoot);
const entries = computed(() => catalog.value?.entries ?? []);
const candidates = computed(() => catalog.value?.candidates ?? []);
const nodes = computed(() => combinedDirectory(map.value?.nodes ?? [], catalog.value));
const project = computed(() =>
  typeof route.query.project === "string" ? route.query.project : "",
);
const entry = computed(() => entries.value.find((e) => e.dir === project.value));
const node = computed(() => nodes.value.find((e) => e.dir === project.value));
const pending = computed(() =>
  nodes.value.flatMap((n) =>
    n.state === "archived"
      ? []
      : (n.metadata?.todos ?? []).map((item, index) => ({ dir: n.dir, name: n.name, item, index })),
  ),
);
const tags = computed(() => [
  ...new Set([
    "全部",
    "收藏",
    "有变更",
    ...Object.values(projectFilters),
    ...nodes.value.map((n) => n.category),
  ]),
]);
const visible = computed(() =>
  nodes.value
    .filter((n) => {
      const t = tag.value;
      const state =
        t === "已归档"
          ? n.state === "archived"
          : t === "未登记"
            ? n.state === "discovered"
            : n.state !== "archived" &&
              (t === "全部" ||
                t === n.category ||
                (t === "收藏" && stars.value.includes(n.dir)) ||
                (t === "有变更" && n.changes > 0) ||
                (t === "有待办" && !!n.metadata?.todos?.length) ||
                (t === "维护中" && n.state === "active") ||
                (t === "已暂停" && n.state === "paused"));
      return (
        state &&
        [
          n.dir,
          n.name,
          n.category,
          n.metadata?.domain,
          n.metadata?.description,
          ...(n.metadata?.todos ?? []),
          ...n.stack,
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.value.trim().toLowerCase())
      );
    })
    .sort((a, b) => Number(stars.value.includes(b.dir)) - Number(stars.value.includes(a.dir))),
);
watch(
  () => route.query.filter,
  (value) => {
    const filter =
      typeof value === "string" && Object.hasOwn(projectFilters, value)
        ? projectFilters[value]
        : undefined;
    if (filter) tag.value = filter;
    if (filter) activity.value = false;
  },
  { immediate: true },
);
watch(project, (dir) => {
  if (dir) activity.value = false;
});
function inspect(dir: string) {
  activity.value = false;
  void router.push({ path: "/overview", query: { ...route.query, project: dir || undefined } });
}
function showDirectory() {
  activity.value = false;
  if (project.value) void router.replace({ query: { ...route.query, project: undefined } });
}
function showActivity() {
  if (project.value) void router.replace({ query: { ...route.query, project: undefined } });
  activity.value = !activity.value;
}
function chooseFilter() {
  showDirectory();
  const value = Object.keys(projectFilters).find((key) => projectFilters[key] === tag.value);
  void router.replace({ query: { ...route.query, project: undefined, filter: value } });
}
function toggle(dir: string) {
  stars.value = stars.value.includes(dir)
    ? stars.value.filter((d) => d !== dir)
    : [...stars.value, dir];
}
const copyMessage = ref(""),
  manualInstruction = ref("");
const { start, stop } = useTimeoutFn(
  () => {
    copyMessage.value = "";
  },
  2800,
  { immediate: false },
);
async function copyProject(text: string) {
  stop();
  manualInstruction.value = "";
  const ok = await copyText(text);
  copyMessage.value = ok ? "已复制，未发送" : "复制失败，请手动复制下方指令";
  if (ok) start();
  else manualInstruction.value = text;
}
function runAction(item: Entry, action: ProjectAction) {
  const text = projectInstruction(action, item, repositoryRoot.value);
  return copyProject(action === "start" ? text : withDesktopEndpoint(text));
}
function register(dir: string) {
  return copyProject(
    withDesktopEndpoint(
      managementRequest(
        renderPrompt("project-register", { 项目目录: JSON.stringify(dir) }),
        repositoryRoot.value,
      ),
    ),
  );
}
const total = computed(() => nodes.value.reduce((sum, n) => sum + n.changes, 0));
let revision = 0;
const loading = ref(false);
async function load() {
  const request = ++revision;
  loading.value = true;
  const results = await Promise.allSettled([fetchMap(), loadRegistry(), historyOf({})]);
  if (request !== revision) return;
  const [mapResult, registryResult, historyResult] = results;
  if (mapResult?.status === "fulfilled") map.value = mapResult.value;
  if (registryResult?.status === "fulfilled") catalog.value = registryResult.value;
  if (historyResult?.status === "fulfilled") log.value = historyResult.value;
  error.value = results
    .flatMap((r) => (r.status === "rejected" ? [errorMessage(r.reason)] : []))
    .join(" · ");
  loading.value = false;
}
onMounted(async () => {
  await load();
  await nextTick();
  if (!q.value.trim() && !tags.value.includes(tag.value)) tag.value = "全部";
  if (viewport.value) viewport.value.scrollTop = previous.top;
});
onBeforeUnmount(() => {
  revision++;
  previous.top = viewport.value?.scrollTop ?? 0;
  previous.tag = tag.value;
  previous.query = q.value;
});
useIntervalFn(() => {
  if (!document.hidden && windowActive.value) void load();
}, 30000);
</script>
<template>
  <AppWorkspace label="项目总览" :scroll="false">
    <template #toolbar>
      <label
        class="flex h-8 min-w-0 flex-[1_1_10rem] items-center gap-1.5 rounded-lg border border-line bg-surface px-2 focus-within:border-accent"
      >
        <Search :size="15" class="shrink-0 text-ink-soft" />
        <input
          id="project-search"
          v-model="q"
          aria-label="搜索目录或技术栈"
          type="search"
          placeholder="目录、技术栈、待办"
          class="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          @focus="showDirectory"
        >
      </label>
      <SearchSelect
        v-model="tag"
        size="compact"
        class="max-w-36"
        aria-label="项目筛选"
        :options="tags.map((t) => ({ value: t, label: t }))"
        @change="chooseFilter"
      />
      <div class="segmented">
        <button
          v-for="g in [false, true]"
          :key="String(g)"
          type="button"
          class="grid size-6 place-items-center rounded-md"
          :class="grid === g ? 'bg-surface text-accent shadow-sm' : 'text-ink-soft'"
          :aria-pressed="grid === g"
          :aria-label="g ? '网格视图' : '列表视图'"
          @click="
            grid = g;
            showDirectory();
          "
        >
          <component :is="g ? LayoutGrid : List" :size="15" />
        </button>
      </div>
      <nav aria-label="项目工具" class="ml-auto flex flex-wrap items-center gap-1 text-xs">
        <CopyInstruction
          label="复制新建指令"
          :instruction="managementRequest(renderPrompt('project-create'), repositoryRoot)"
        />
        <RouterLink
          :to="{ path: '/map', query: { project: project || undefined } }"
          class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-accent-soft hover:text-accent"
          ><Network :size="15" />项目地图</RouterLink
        >
        <button
          type="button"
          aria-label="刷新项目"
          :disabled="loading"
          class="grid size-8 place-items-center rounded-md hover:bg-accent-soft"
          @click="load"
        >
          <RefreshCw :size="15" :class="{ 'motion-safe:animate-spin': loading }" />
        </button>
        <button
          type="button"
          class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-accent-soft"
          :aria-pressed="activity && !project"
          @click="showActivity"
        >
          <PanelRight :size="15" />动态
        </button>
      </nav>
    </template>
    <div class="flex h-full min-h-0 min-w-0 flex-col">
      <div
        v-if="copyMessage"
        role="status"
        class="shrink-0 border-b border-line px-3 py-1 text-xs text-accent"
      >
        {{ copyMessage
        }}<textarea
          v-if="manualInstruction"
          :value="manualInstruction"
          readonly
          class="field mt-1 w-full"
          aria-label="手动复制项目指令"
          rows="3"
        />
      </div>
      <div
        v-if="error || map?.errors.length"
        role="alert"
        class="max-h-24 shrink-0 overflow-auto border-b border-line px-3 py-2 text-xs text-ochre [overflow-wrap:anywhere]"
      >
        <p v-if="error">
          {{ error }}
          <button type="button" class="text-accent hover:underline" @click="load">重试</button>
        </p>
        <p v-for="issue in map?.errors" :key="issue">{{ issue }}</p>
      </div>
      <p v-if="!map && !catalog && !error" role="status" class="p-4 text-sm text-ink-soft">
        正在读取项目…
      </p>
      <div
        v-if="map || catalog"
        class="grid min-h-0 flex-1 grid-cols-1 grid-rows-1"
        :class="
          project
            ? '@min-[820px]/app:grid-cols-[minmax(0,1fr)_clamp(17rem,38%,42rem)]'
            : '@min-[820px]/app:grid-cols-[minmax(0,1fr)_clamp(15rem,25%,22rem)]'
        "
      >
        <section
          ref="viewport"
          aria-label="项目目录"
          class="min-w-0 overflow-auto overscroll-contain bg-surface @min-[820px]/app:block"
          :class="{ hidden: !!project || activity }"
        >
          <ProjectDirectory
            :nodes="visible"
            :stars="stars"
            :grid="grid"
            :current="project"
            :entries="entries"
            :candidates="candidates"
            @toggle="toggle"
            @inspect="inspect"
            @copy="runAction"
            @register="register"
          />
        </section>
        <aside
          v-if="project"
          aria-label="项目检查器"
          class="min-w-0 overflow-auto overscroll-contain bg-paper/60 text-[13px] @min-[820px]/app:border-l @min-[820px]/app:border-line"
        >
          <button
            type="button"
            class="sticky top-0 z-10 flex w-full items-center gap-1 border-b border-line bg-surface px-3 py-2 text-xs text-accent"
            @click="showDirectory"
          >
            <ArrowLeft :size="14" />返回目录
          </button>
          <RegistryView
            v-if="catalog"
            :key="project"
            :entry="entry"
            :node="node"
            :candidate="candidates.includes(project)"
            :dir="project"
            :repository-root="repositoryRoot"
          />
          <p v-else class="p-4 text-xs text-ink-soft" role="status">
            {{ loading ? "正在读取项目资料…" : "项目资料暂不可用，请重试" }}
          </p>
        </aside>
        <aside
          v-else
          aria-label="项目动态"
          class="min-w-0 overflow-auto overscroll-contain bg-paper/60 text-[13px] @min-[820px]/app:block @min-[820px]/app:border-l @min-[820px]/app:border-line"
          :class="{ hidden: !activity }"
        >
          <button
            v-if="activity"
            type="button"
            class="flex w-full items-center gap-1 border-b border-line px-3 py-2 text-xs text-accent @min-[820px]/app:hidden"
            @click="showDirectory"
          >
            <ArrowLeft :size="14" />返回目录
          </button>
          <ProjectActivity
            :nodes="nodes"
            :total="total"
            :pending="pending"
            :log="log"
            :error="error"
          />
        </aside>
      </div>
    </div>
    <template #status>
      <span v-if="map" class="flex min-w-0 items-center gap-1 font-mono"
        ><GitBranch :size="13" /><span class="truncate">{{ map.branch }}</span></span
      >
      <span v-if="map || catalog"
        >{{ visible.length }} / {{ nodes.length }} 个目录 · {{ pending.length }} 项待办</span
      >
      <button
        v-if="catalog"
        type="button"
        class="ml-auto text-accent hover:underline"
        @click="
          tag = '未登记';
          chooseFilter();
        "
      >
        {{ candidates.length }} 个可登记目录
      </button>
    </template>
  </AppWorkspace>
</template>
