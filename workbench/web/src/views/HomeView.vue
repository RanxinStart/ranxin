<script setup lang="ts">
import { ArrowUpRight, Box, GitBranch, Search, Star } from "@lucide/vue";
import { useIntervalFn, useStorage } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { errorMessage, fetchMap } from "@/api";
import { type History, historyOf } from "@/apiWorkspace";
import type { ProjectMap } from "@/types/map";
import { canonicalPath } from "../../../../scripts/layout.mjs";

const map = ref<ProjectMap>(),
  log = ref<History>(),
  error = ref(""),
  q = ref(""),
  tag = ref("全部");
const stars = useStorage<string[]>("ranxin:stars", []);
stars.value = [...new Set(stars.value.map((dir) => canonicalPath(dir)))];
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
async function load() {
  try {
    map.value = await fetchMap();
    log.value = await historyOf({});
    error.value = "";
  } catch (e) {
    error.value = errorMessage(e);
  }
}
onMounted(load);
useIntervalFn(() => {
  if (!document.hidden) void load();
}, 30000);
</script>
<template>
  <div class="h-full overflow-auto">
    <div class="mx-auto max-w-[1600px] px-8 py-8 xl:px-12">
      <header class="mb-8 flex items-center justify-between">
        <div>
          <p class="mb-1 flex items-center gap-2 font-mono text-xs tracking-widest text-accent">
            <GitBranch :size="15" />RANXIN / {{ map?.branch }}
          </p>
          <h1 class="text-3xl font-semibold">项目总览</h1>
        </div>
        <RouterLink to="/registry" class="ml-auto mr-5 font-medium text-accent hover:underline"
          >管理项目</RouterLink
        >
        <RouterLink
          to="/map"
          class="flex items-center gap-3 rounded-xl bg-accent px-5 py-3 font-medium text-surface"
          >探索架构 <ArrowUpRight :size="18" /></RouterLink
        >
      </header>
      <p v-if="error" role="alert">{{ error }} <button type="button" @click="load">重试</button></p>
      <p v-for="issue in map?.errors" :key="issue" class="text-ochre">{{ issue }}</p>
      <p v-if="!map && !error">正在读取工作区…</p>
      <div v-else class="grid gap-7 xl:grid-cols-[minmax(0,1fr)_290px]">
        <section class="min-w-0">
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <div class="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
              <Search :size="16" />
              <input
                id="project-search"
                aria-label="搜索目录或技术栈"
                v-model="q"
                type="search"
                class="w-48 bg-transparent outline-none"
                placeholder="搜索目录、技术栈"
              >
            </div>
            <select
              v-model="tag"
              class="rounded-lg border border-line bg-surface px-3 py-2"
              aria-label="项目筛选"
            >
              <option v-for="t in tags" :key="t">{{ t }}</option>
            </select>
            <span class="ml-auto text-xs text-ink-soft">{{ visible.length }} 个目录</span>
          </div>
          <div class="panel divide-y divide-line">
            <div
              v-for="n in visible"
              :key="n.dir"
              class="group flex items-center gap-4 px-4 py-3 hover:bg-accent-soft/50"
            >
              <button
                type="button"
                :aria-label="'收藏 ' + n.name"
                :aria-pressed="stars.includes(n.dir)"
                @click="toggle(n.dir)"
              >
                <Star
                  :size="16"
                  :class="
                    stars.includes(n.dir) ? 'fill-amber-400 text-amber-500' : 'text-ink-soft/45'
                  "
                />
              </button>
              <RouterLink
                :to="{ path: '/map', query: { project: n.dir } }"
                :title="n.metadata?.description"
                class="flex min-w-0 flex-1 items-center gap-3"
              >
                <span class="rounded-xl bg-paper p-3 text-accent"><Box :size="18" /></span>
                <span class="flex-1"
                  ><strong class="group-hover:text-accent">{{ n.name }}</strong
                  ><small v-if="n.state === 'paused'" class="text-ochre"> · 暂停</small
                  ><small class="block font-mono text-ink-soft">{{ n.dir }}</small></span
                >
                <span class="text-xs text-ink-soft">{{ n.stack.join(" · ") || n.category }}</span>
                <span
                  class="rounded bg-paper px-2 py-1 font-mono text-xs"
                  :class="n.priority === 0 ? 'text-ochre' : 'text-ink-soft'"
                  >P{{ n.priority }}</span
                >
              </RouterLink>
              <RouterLink
                v-if="n.dir !== '.' && n.state !== 'discovered'"
                :to="{ path: '/registry', query: { project: n.dir } }"
                class="text-xs text-ink-soft hover:text-accent"
                :aria-label="'管理 ' + n.name"
                >管理</RouterLink
              >
              <RouterLink
                class="w-20 text-right text-xs hover:underline"
                :class="n.changes ? 'text-accent' : 'text-ink-soft'"
                :to="{ path: '/git', query: { project: n.dir } }"
                >{{
                  n.changes ? n.changes + " 变更" : "历史 ↗"
                }}</RouterLink
              >
            </div>
            <p v-if="!visible.length" class="p-8 text-center text-ink-soft">没有匹配目录</p>
          </div>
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
