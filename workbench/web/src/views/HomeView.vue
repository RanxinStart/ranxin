<script setup lang="ts">
import { ArrowUpRight, GitBranch, LayoutGrid, List, Search } from "@lucide/vue";
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, inject, nextTick, onBeforeUnmount, onMounted, type Ref, ref } from "vue";
import { errorMessage, fetchMap } from "@/api";
import { type History, historyOf } from "@/apiWorkspace";
import { directoryState } from "@/components/project/directoryState";
import ProjectDirectory from "@/components/project/ProjectDirectory.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";

import type { ProjectMap } from "@/types/map";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const windowActive = inject<Ref<boolean>>("v5WindowActive", ref(true));
const project = inject<Ref<string>>("v5Project", ref(""));
const grid = useStorage("ranxin:v5:overview:grid", true);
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
    log.value = await historyOf({});
    error.value = "";
  } catch (e) {
    error.value = errorMessage(e);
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
  <div ref="viewport" class="@container h-full overflow-auto">
    <div class="p-4 @min-[700px]:p-5 @min-[1600px]:p-6">
      <header class="mb-4 flex flex-wrap items-center justify-between gap-y-3">
        <div class="w-full @min-[630px]:w-auto">
          <p class="mb-1 flex items-center gap-2 font-mono text-xs tracking-widest text-accent">
            <GitBranch :size="15" />RANXIN / {{ map?.branch }}
          </p>
          <h1 class="text-xl font-semibold">项目总览</h1>
        </div>
        <RouterLink
          :to="{ path: '/registry', query: { project: project || undefined } }"
          class="@min-[630px]:ml-auto mr-5 font-medium text-accent hover:underline"
          >管理项目</RouterLink
        >
        <RouterLink
          :to="{ path: '/map', query: { project: project || undefined } }"
          class="flex items-center gap-3 rounded-xl bg-accent px-5 py-3 font-medium text-surface"
          >探索架构 <ArrowUpRight :size="18" /></RouterLink
        >
      </header>
      <p v-if="error" role="alert">{{ error }} <button type="button" @click="load">重试</button></p>
      <p v-for="issue in map?.errors" :key="issue" class="text-ochre">{{ issue }}</p>
      <p v-if="!map && !error">正在读取工作区…</p>
      <div v-else class="grid gap-5 @min-[1020px]:grid-cols-[minmax(0,1fr)_minmax(16rem,20%)]">
        <section class="min-w-0">
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <div class="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
              <Search :size="16" />
              <input
                id="project-search"
                aria-label="搜索目录或技术栈"
                v-model="q"
                type="search"
                class="min-w-0 w-40 bg-transparent outline-none"
                placeholder="搜索目录、技术栈"
              >
            </div>
            <SearchSelect
              v-model="tag"
              aria-label="项目筛选"
              :options="tags.map((t) => ({ value: t, label: t }))"
            />
            <span class="ml-auto text-xs text-ink-soft">{{ visible.length }} 个目录</span>
            <div class="flex gap-1 rounded-lg border border-line bg-surface p-1">
              <button
                v-for="g in [true, false]"
                :key="String(g)"
                type="button"
                class="grid size-8 place-items-center rounded-md"
                :class="grid === g ? 'bg-accent-soft text-accent' : 'text-ink-soft'"
                :aria-pressed="grid === g"
                :aria-label="g ? '网格视图' : '列表视图'"
                @click="grid = g"
              >
                <component :is="g ? LayoutGrid : List" :size="16" />
              </button>
            </div>
          </div>
          <ProjectDirectory
            :nodes="visible"
            :stars="stars"
            :grid="grid"
            :current="project"
            @toggle="toggle"
          />
        </section>
        <aside>
          <RouterLink to="/git" class="block rounded-2xl bg-[#172e54] p-6 text-white"
            ><span class="text-blue-200">本地文件变更</span
            ><strong class="my-3 block text-4xl">{{ total }}</strong>
            <span class="mb-4 flex h-2 gap-1 overflow-hidden rounded bg-white/10"
              ><span
                v-for="(n, i) in nodes.filter((n) => n.changes)"
                :key="n.dir"
                :style="{
                  flex: n.changes,
                  background: ['#7abbff', '#53cfbe', '#ffb967', '#b7adff'][i % 4],
                }"
              /></span
            >
            <span class="text-xs"
              >{{ nodes.filter((n) => n.changes).length }}
              个目录有改动　查看明细 →</span
            ></RouterLink
          >
          <h2 class="mb-3 mt-7 flex items-center justify-between text-lg font-semibold">
            项目待办 · {{ pending.length }}
            <RouterLink class="text-xs text-accent" to="/registry?filter=todos">管理 ↗</RouterLink>
          </h2>
          <p v-if="!pending.length" class="text-sm text-ink-soft">暂无待办</p>
          <RouterLink
            v-for="task in pending.slice(0, 5)"
            :key="task.dir + ':' + task.index"
            class="block border-b border-line py-2 hover:text-accent"
            :to="{ path: '/registry', query: { project: task.dir } }"
          >
            <small class="text-ink-soft">{{ task.name }}</small
            ><span class="line-clamp-2 text-sm">{{ task.item }}</span>
          </RouterLink>
          <h2 class="mb-3 mt-7 text-lg font-semibold">最近提交</h2>
          <div
            v-for="(c, i) in log?.commits.slice(0, 6)"
            :key="c.id"
            class="border-l border-line pb-5 pl-4"
          >
            <RouterLink
              :to="{ path: '/git', query: { head: c.id, base: log?.commits[i + 1]?.id } }"
              class="line-clamp-2 hover:text-accent"
              >{{
                c.title
              }}</RouterLink
            ><small class="font-mono text-ink-soft">{{ c.id.slice(0, 7) }} · {{ c.date }}</small>
          </div>
        </aside>
      </div>
    </div>
  </div>
</template>
