<script setup lang="ts">
import {
  AppWindow,
  GitBranch,
  Layers3,
  LayoutGrid,
  List,
  Network,
  PanelRight,
  Search,
} from "@lucide/vue";
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, type Ref, ref } from "vue";
import { errorMessage, fetchMap } from "@/api";
import { type History, historyOf } from "@/apiWorkspace";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { directoryState } from "@/components/project/directoryState";
import ProjectDirectory from "@/components/project/ProjectDirectory.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { usePreference } from "@/lib/desktopPreferences";

import type { ProjectMap } from "@/types/map";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const windowActive = inject<Ref<boolean>>("v5WindowActive", ref(true));
const project = inject<Ref<string>>("v5Project", ref(""));
const grid = usePreference("ranxin:v5:overview:grid", false);
const activity = ref(false);
const viewport = ref<HTMLElement>();
const previous = directoryState;
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref<ProjectMap>()),
  log = ref<History>(),
  error = ref(""),
  q = ref(previous?.query ?? ""),
  tag = ref(previous?.tag ?? "全部");
const stars = useStorage<string[]>("ranxin:stars", []);
stars.value = [
  ...new Set(
    (Array.isArray(stars.value) ? stars.value : [])
      .filter((dir) => typeof dir === "string")
      .map((dir) => canonicalPath(dir)),
  ),
];
const nodes = computed(() => map.value?.nodes ?? []);
const pending = computed(() =>
  nodes.value.flatMap((n) => {
    const tasks = n.metadata?.todos;
    if (n.state === "archived" || !Array.isArray(tasks)) return [];
    return tasks
      .filter((item) => typeof item === "string")
      .map((item, index) => ({ dir: n.dir, name: n.name, item, index }));
  }),
);
const tags = computed(() => [
  "全部",
  "收藏",
  "有变更",
  "已归档",
  ...new Set(nodes.value.map((n) => n.category)),
]);
const visible = computed(() =>
  nodes.value
    .filter((n) => {
      const t = tag.value;
      return (
        (t === "已归档"
          ? n.state === "archived"
          : n.state !== "archived" &&
            (t === "全部" ||
              t === n.category ||
              (t === "收藏" && stars.value.includes(n.dir)) ||
              (t === "有变更" && n.changes > 0))) &&
        [n.dir, n.name, n.metadata?.domain, n.metadata?.description, ...n.stack]
          .join(" ")
          .toLowerCase()
          .includes(q.value.trim().toLowerCase())
      );
    })
    .sort((a, b) => Number(stars.value.includes(b.dir)) - Number(stars.value.includes(a.dir))),
);
function toggle(dir: string) {
  stars.value = stars.value.includes(dir)
    ? stars.value.filter((d) => d !== dir)
    : [...stars.value, dir];
}
const total = computed(() => nodes.value.reduce((s, n) => s + n.changes, 0));
let revision = 0;
async function load() {
  const request = ++revision;
  try {
    const snapshot = await fetchMap();
    if (request !== revision) return;
    map.value = snapshot;
    const history = await historyOf({});
    if (request !== revision) return;
    log.value = history;
    error.value = "";
  } catch (e) {
    if (request === revision) error.value = errorMessage(e);
  }
}
onMounted(async () => {
  await load();
  await nextTick();
  if (previous && viewport.value && !q.value.trim() && !tags.value.includes(tag.value))
    tag.value = "全部";
  if (previous && viewport.value) viewport.value.scrollTop = previous.top;
});
onBeforeUnmount(() => {
  revision++;
  if (previous) {
    previous.top = viewport.value?.scrollTop ?? 0;
    previous.tag = tag.value;
    previous.query = q.value;
  }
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
          placeholder="搜索目录、技术栈"
          class="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          @focus="activity = false"
        >
      </label>
      <SearchSelect
        v-model="tag"
        size="compact"
        class="max-w-36"
        aria-label="项目筛选"
        :options="tags.map((t) => ({ value: t, label: t }))"
        @change="activity = false"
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
          :title="g ? '网格视图' : '列表视图'"
          @click="
            grid = g;
            activity = false;
          "
        >
          <component :is="g ? LayoutGrid : List" :size="15" />
        </button>
      </div>
      <nav aria-label="项目工具" class="ml-auto flex flex-wrap items-center gap-1 text-xs">
        <RouterLink
          :to="{ path: '/registry', query: { dependencies: '1' } }"
          class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-accent-soft hover:text-accent"
        >
          <Layers3 :size="15" />依赖总览</RouterLink
        >
        <RouterLink
          :to="{ path: '/registry', query: { project: project || undefined } }"
          class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-accent-soft hover:text-accent"
        >
          <AppWindow :size="15" />管理项目</RouterLink
        >
        <RouterLink
          :to="{ path: '/map', query: { project: project || undefined } }"
          class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-accent-soft hover:text-accent"
        >
          <Network :size="15" />探索架构</RouterLink
        >
        <button
          type="button"
          class="flex h-8 items-center gap-1 rounded-md px-2 hover:bg-accent-soft @min-[820px]/app:hidden"
          :class="{ 'bg-accent-soft text-accent': activity }"
          :aria-pressed="activity"
          @click="activity = !activity"
        >
          <PanelRight :size="15" />{{ activity ? "返回目录" : "动态" }}
        </button>
      </nav>
    </template>
    <div class="flex h-full min-h-0 flex-col">
      <div
        v-if="error || map?.errors.length"
        role="alert"
        class="max-h-[40%] shrink-0 overflow-auto border-b border-line px-3 py-2 text-xs text-ochre [overflow-wrap:anywhere]"
      >
        <p v-if="error">
          {{ error }}
          <button type="button" class="text-accent hover:underline" @click="load">重试</button>
        </p>
        <p v-for="issue in map?.errors" :key="issue">{{ issue }}</p>
      </div>
      <p v-if="!map && !error" role="status" class="p-4 text-sm text-ink-soft">正在读取工作区…</p>
      <div
        v-if="map"
        class="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 @min-[820px]/app:grid-cols-[minmax(0,1fr)_clamp(15rem,25%,22rem)]"
      >
        <section
          ref="viewport"
          aria-label="项目目录"
          class="min-w-0 overflow-auto overscroll-contain bg-surface @min-[820px]/app:block"
          :class="{ hidden: activity }"
        >
          <ProjectDirectory
            :nodes="visible"
            :stars="stars"
            :grid="grid"
            :current="project"
            @toggle="toggle"
          />
        </section>
        <aside
          aria-label="项目动态"
          class="min-w-0 overflow-auto overscroll-contain bg-paper/60 text-[13px] @min-[820px]/app:block @min-[820px]/app:border-l @min-[820px]/app:border-line"
          :class="{ hidden: !activity }"
        >
          <RouterLink to="/git" class="block border-b border-line px-4 py-3 hover:bg-accent-soft">
            <span class="flex items-center justify-between gap-2 font-medium"
              >本地文件变更<strong class="text-accent">{{ total }}</strong></span
            >
            <span class="my-2 flex h-1 gap-px overflow-hidden rounded bg-line">
              <span
                v-for="(n, i) in nodes.filter((n) => n.changes)"
                :key="n.dir"
                :title="n.name + ' · ' + n.changes"
                :style="{
                  flex: n.changes,
                  background: ['#548aff', '#3cb2a5', '#e9a23b', '#9e8adb'][i % 4],
                }"
              />
            </span>
            <span class="flex justify-between gap-1 text-xs text-ink-soft"
              >{{ nodes.filter((n) => n.changes).length }}
              个目录有改动<span class="text-accent">查看明细</span></span
            >
          </RouterLink>
          <section class="border-b border-line px-4 py-3">
            <h2 class="mb-1 flex items-center justify-between gap-1 font-semibold">
              项目待办 · {{ pending.length }}
              <RouterLink
                class="text-xs font-normal text-accent hover:underline"
                to="/registry?filter=todos"
                >管理</RouterLink
              >
            </h2>
            <p v-if="!pending.length" class="py-1 text-xs text-ink-soft">暂无待办</p>
            <RouterLink
              v-for="task in pending.slice(0, 5)"
              :key="task.dir + ':' + task.index"
              class="block py-1.5 hover:text-accent"
              :to="{ path: '/registry', query: { project: task.dir } }"
            >
              <small class="block truncate text-ink-soft">{{ task.name }}</small>
              <span class="line-clamp-2 break-all" :title="task.item">{{ task.item }}</span>
            </RouterLink>
          </section>
          <section class="px-4 py-3">
            <h2 class="mb-1 font-semibold">最近提交</h2>
            <p v-if="!log && !error" class="text-xs text-ink-soft">正在读取记录…</p>
            <p v-if="log && !log.commits.length" class="text-xs text-ink-soft">暂无提交</p>
            <RouterLink
              v-for="(c, i) in log?.commits.slice(0, 6)"
              :key="c.id"
              :to="{ path: '/git', query: { head: c.id, base: log?.commits[i + 1]?.id } }"
              class="block py-1.5 hover:text-accent"
            >
              <span class="line-clamp-2 break-all" :title="c.title">{{ c.title }}</span>
              <small class="font-mono text-ink-soft">{{ c.id.slice(0, 7) }} · {{ c.date }}</small>
            </RouterLink>
          </section>
        </aside>
      </div>
    </div>
    <template #status>
      <span v-if="map" class="flex min-w-0 items-center gap-1 font-mono"
        ><GitBranch :size="13" class="shrink-0" />
        <span class="truncate">{{ map.branch }}</span></span
      >
      <span v-if="map" class="ml-auto shrink-0"
        >{{ visible.length }}
        / {{ nodes.length }} 个目录 · {{ pending.length }} 项待办</span
      >
    </template>
  </AppWorkspace>
</template>
