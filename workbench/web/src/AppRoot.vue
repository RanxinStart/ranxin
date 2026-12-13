<script setup lang="ts">
import {
  Activity,
  BookOpen,
  FolderKanban,
  GitBranch,
  History,
  Layers,
  LayoutGrid,
  Moon,
  Network,
  Palette,
  PanelLeft,
  Search,
  Sun,
  Terminal,
} from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { onKeyStroke, useDark, useStorage } from "@vueuse/core";
import { computed, nextTick, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage, fetchMap } from "@/api";
import type { MapNode } from "@/types/map";

const route = useRoute(),
  router = useRouter();
const dark = useDark({ storageKey: "ranxin:theme" });
const compact = useStorage("ranxin:compact", false);
const links = [
  { path: "/", label: "项目总览", icon: LayoutGrid },
  { path: "/registry", label: "项目管理", icon: FolderKanban },
  { path: "/map", label: "项目地图", icon: Network },
  { path: "/git", label: "Git 变更", icon: GitBranch },
  { path: "/baselines", label: "AI 变更", icon: History },
  { path: "/health", label: "架构诊断", icon: Activity },
  { path: "/jobs", label: "工程任务", icon: Terminal },
  { path: "/studio", label: "创作空间", icon: Palette },
  { path: "/rules", label: "规则库", icon: BookOpen },
];
const dialog = ref<HTMLDialogElement>(),
  input = ref<HTMLInputElement>(),
  text = ref(""),
  error = ref("");
const projects = ref<MapNode[]>([]);
const matches = computed(() =>
  [
    ...links.map((l) => ({ title: l.label, to: l.path })),
    ...projects.value.map((n) => ({
      title: n.name + " · " + n.dir,
      to: "/map?project=" + encodeURIComponent(n.dir),
    })),
  ].filter((n) => n.title.toLowerCase().includes(text.value.toLowerCase())),
);
const selected = ref(0);
watch(text, () => {
  selected.value = 0;
});
function move(step: number) {
  const count = matches.value.length;
  if (!count) return;
  selected.value = (selected.value + step + count) % count;
  dialog.value?.querySelectorAll("button")[selected.value]?.scrollIntoView({ block: "nearest" });
}
async function open() {
  selected.value = 0;
  text.value = "";
  error.value = "";
  dialog.value?.showModal();
  await nextTick();
  input.value?.focus();
  try {
    projects.value = (await fetchMap()).nodes;
  } catch (e) {
    error.value = errorMessage(e);
  }
}
function go(to?: string) {
  if (to) {
    dialog.value?.close();
    void router.push(to);
  }
}
onKeyStroke(["k", "K"], (e) => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    void open();
  }
});
</script>
<template>
  <div class="flex h-dvh overflow-hidden bg-paper text-ink">
    <aside
      :class="compact ? 'w-16' : 'w-48'"
      class="flex shrink-0 flex-col gap-2 border-r border-line bg-surface p-3 transition-[width]"
    >
      <RouterLink
        to="/"
        class="mb-4 flex items-center gap-2 px-2 py-3 text-lg font-bold tracking-tight"
        ><Layers class="shrink-0 text-accent" />
        <span v-if="!compact"
          >Ranxin <small class="font-mono text-xs text-accent">V4</small></span
        ></RouterLink
      >
      <button
        type="button"
        title="搜索 Ctrl K"
        @click="open"
        class="mb-3 flex items-center gap-2 rounded-lg border border-line p-2 text-ink-soft"
      >
        <Search :size="17" />
        <template v-if="!compact">搜索<kbd class="ml-auto text-xs">Ctrl K</kbd></template>
      </button>
      <nav class="space-y-1">
        <RouterLink
          v-for="item in links"
          :key="item.path"
          :to="item.path"
          :title="item.label"
          class="flex items-center gap-3 rounded-lg p-2.5 hover:bg-paper"
          :class="
            route.path === item.path ||
            (item.path === '/studio' && route.name === 'project') ||
            (item.path === '/rules' && route.name === 'rules')
              ? 'bg-accent-soft font-semibold text-accent'
              : 'text-ink-soft'
          "
          ><component :is="item.icon" :size="18" />
          <span v-if="!compact">{{ item.label }}</span></RouterLink
        >
      </nav>
      <button
        type="button"
        class="mt-auto flex items-center gap-3 p-2 text-ink-soft"
        title="切换主题"
        @click="dark = !dark"
      >
        <component :is="dark ? Sun : Moon" :size="18" />
        <span v-if="!compact">{{ dark ? "浅色" : "深色" }}模式</span>
      </button>
      <button
        type="button"
        class="flex items-center gap-3 p-2 text-ink-soft"
        title="切换侧栏"
        @click="compact = !compact"
      >
        <PanelLeft :size="18" /><span v-if="!compact">收起侧栏</span>
      </button>
    </aside>
    <main
      v-if="route.name !== 'project' && route.name !== 'workbench'"
      class="min-h-0 min-w-0 flex-1 overflow-hidden"
    >
      <RouterView />
    </main>
    <main v-else class="flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <div
        class="min-h-0 min-w-0"
        :class="
          route.params.id ? 'w-64 shrink-0 border-r border-line bg-surface/65' : 'flex flex-1'
        "
      >
        <RouterView name="catalog" />
      </div>
      <section v-if="route.params.id" class="min-h-0 min-w-0 flex-1"><RouterView /></section>
    </main>
  </div>
  <dialog
    ref="dialog"
    aria-label="全局搜索"
    class="mx-auto mt-[14vh] w-[540px] rounded-2xl border border-line bg-surface p-4 text-ink shadow-xl backdrop:bg-black/35"
  >
    <input
      ref="input"
      v-model="text"
      class="field"
      placeholder="搜索项目或功能 · Enter 进入 · Esc 关闭"
      @keydown.down.prevent="move(1)"
      @keydown.up.prevent="move(-1)"
      @keydown.enter="go(matches[selected]?.to)"
    >
    <p v-if="error">{{ error }}</p>
    <div class="mt-3 max-h-[50vh] overflow-auto">
      <button
        v-for="(item, index) in matches"
        :key="item.to"
        type="button"
        class="block w-full rounded-lg p-3 text-left hover:text-accent"
        :class="{ 'bg-accent-soft': index === selected }"
        @click="go(item.to)"
      >
        {{ item.title }}
      </button>
      <p v-if="!matches.length" class="p-4 text-ink-soft">没有匹配项</p>
    </div>
  </dialog>
  <FunctionGenView />
</template>
