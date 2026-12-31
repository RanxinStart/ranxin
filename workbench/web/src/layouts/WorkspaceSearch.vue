<script setup lang="ts">
import {
  ArrowUpRight,
  ClipboardList,
  FolderKanban,
  House,
  ListChecks,
  Search,
  Server,
  X,
} from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { client, fetchActivity } from "@/api";
import AppIcon from "@/components/desktop/AppIcon.vue";
import { type DesktopApp, findApp } from "@/components/desktop/desktopApps";
import { manualTasks } from "@/composables/useCoordination";
import { apps } from "@/composables/useWorkspace";
import type { MapNode } from "@/types/map";

const props = defineProps<{ projects: MapNode[]; link: (path: string) => string }>();
const router = useRouter();
const emit = defineEmits<{ open: [path: string] }>();
const menu = ref<HTMLDialogElement>(),
  field = ref<HTMLInputElement>(),
  text = ref(""),
  index = ref(0);
type ResultKind = "app" | "project" | "service" | "task" | "manual";
type Result = {
  name: string;
  description: string;
  url: string;
  kind: ResultKind;
  app?: DesktopApp;
};
const resultIcons = {
  app: House,
  project: FolderKanban,
  service: Server,
  task: ListChecks,
  manual: ClipboardList,
};
const results = ref<HTMLElement>();
const extra = ref<Result[]>([]),
  warning = ref("");
const matches = computed<Result[]>(() =>
  [
    ...apps.map(
      (a): Result => ({
        name: a.label,
        kind: "app",
        description: a.path === "/studio" ? "文件夹" : "应用",
        url: props.link(a.path),
        app: findApp(a.path),
      }),
    ),
    ...props.projects.map(
      (n): Result => ({
        name: n.name,
        kind: "project",
        description: n.dir,
        url: "/map?project=" + encodeURIComponent(n.dir),
      }),
    ),
    ...extra.value,
  ].filter((r) =>
    (r.name + " " + r.description).toLowerCase().includes(text.value.trim().toLowerCase()),
  ),
);
watch(text, () => {
  index.value = 0;
  results.value?.scrollTo({ top: 0 });
});
function move(offset: number) {
  const count = matches.value.length;
  if (!count) return;
  index.value = (index.value + offset + count) % count;
  results.value
    ?.querySelectorAll("[data-search-result]")
    [index.value]?.scrollIntoView({ block: "nearest" });
}
let request = 0;
let backdropPressed = false;
const loading = ref(false);
async function show() {
  if (!menu.value || menu.value.open) return;
  menu.value.showModal();
  backdropPressed = false;
  loading.value = true;
  text.value = "";
  index.value = 0;
  warning.value = "";
  extra.value = [];
  const id = ++request;
  await nextTick();
  if (id !== request || !menu.value?.open) return;
  results.value?.scrollTo({ top: 0 });
  field.value?.focus();
  const [services, tasks, manual] = await Promise.allSettled([
    client.get<{ services: { name: string; project: string; dir: string; port: number }[] }>(
      "/services",
    ),
    fetchActivity(),
    manualTasks(),
  ]);
  if (id !== request || !menu.value?.open) return;
  loading.value = false;
  if (services.status === "fulfilled")
    extra.value.push(
      ...services.value.data.services.map(
        (s): Result => ({
          name: s.name,
          kind: "service",
          description: "服务 · :" + s.port,
          url: router.resolve({
            path: "/services",
            query: { service: s.dir, project: s.project || undefined },
          }).fullPath,
        }),
      ),
    );
  if (tasks.status === "fulfilled")
    extra.value.push(
      ...tasks.value.tasks.map(
        (t): Result => ({
          name: t.displayName || t.id,
          kind: "task",
          description: ["任务", t.summary, t.displayName ? t.id : "", t.owner]
            .filter(Boolean)
            .join(" · "),
          url: "/baselines?task=" + encodeURIComponent(t.id),
        }),
      ),
    );
  if (manual.status === "fulfilled")
    extra.value.push(
      ...manual.value.map(
        (t): Result => ({
          name: t.goal,
          kind: "manual",
          description: "本地任务 · " + t.owner,
          url: router.resolve({ path: "/baselines", query: { project: t.project, manual: t.id } })
            .fullPath,
        }),
      ),
    );
  if (manual.status === "rejected" || tasks.status === "rejected" || services.status === "rejected")
    warning.value = "部分本地数据未能加载";
}
function close() {
  request++;
  backdropPressed = false;
  menu.value?.close();
}
function isBackdrop(event: MouseEvent) {
  const dialog = menu.value;
  if (!dialog || event.target !== dialog) return false;
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX >= rect.right ||
    event.clientY < rect.top ||
    event.clientY >= rect.bottom
  );
}
function pressBackdrop(event: PointerEvent) {
  backdropPressed = event.isPrimary && event.button === 0 && isBackdrop(event);
}
function dismissBackdrop(event: MouseEvent) {
  if (backdropPressed && isBackdrop(event)) close();
  backdropPressed = false;
}
function clearSearch() {
  text.value = "";
  field.value?.focus({ preventScroll: true });
}
function go(item?: Result) {
  if (!item) return;
  close();
  emit("open", item.url);
}
defineExpose({ show });
</script>
<template>
  <dialog
    ref="menu"
    aria-label="全局搜索"
    class="mx-auto mt-[min(12dvh,6rem)] h-[min(34rem,79dvh)] w-[min(92vw,40rem)] max-h-none max-w-none select-none flex-col overflow-hidden rounded-[26px] border border-white/60 bg-surface/95 text-ink shadow-2xl ring-1 ring-ink/8 backdrop-blur-3xl backdrop:bg-slate-950/34 backdrop:backdrop-blur-sm open:flex dark:border-white/20 dark:bg-surface/95"
    @pointerdown="pressBackdrop"
    @pointercancel="backdropPressed = false"
    @click="dismissBackdrop"
    @keydown.esc.prevent="close"
    @cancel.prevent="close"
  >
    <header class="flex shrink-0 items-center gap-2.5 border-b border-line/80 px-3 py-3 sm:px-4">
      <div
        class="flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-ink/6 px-3 text-ink-soft focus-within:ring-2 focus-within:ring-accent/55"
      >
        <Search :size="19" class="shrink-0" aria-hidden="true" />
        <input
          ref="field"
          v-model="text"
          type="search"
          placeholder="搜索应用、项目、服务或任务"
          aria-label="搜索内容"
          class="min-w-0 flex-1 select-text bg-transparent text-[15px] text-ink outline-none [&::-webkit-search-cancel-button]:hidden"
          @keydown.enter="!$event.isComposing && go(matches[index])"
          @keydown.down.prevent="move(1)"
          @keydown.up.prevent="move(-1)"
        >
        <button
          v-if="text"
          type="button"
          class="grid size-7 shrink-0 place-items-center rounded-full hover:bg-surface hover:text-ink"
          aria-label="清除搜索"
          @click="clearSearch"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        class="grid size-9 shrink-0 place-items-center rounded-full bg-ink/6 text-ink-soft hover:bg-ink/10 hover:text-ink"
        aria-label="关闭搜索"
        title="关闭搜索（Esc）"
        @click="close"
      >
        <X :size="17" aria-hidden="true" />
      </button>
    </header>
    <div
      class="flex shrink-0 items-center justify-between gap-2 px-5 pt-3 pb-1 text-[11px] font-medium text-ink-soft"
    >
      <span>{{ text.trim() ? "搜索结果" : "应用与工作区" }}</span>
      <span role="status" class="tabular-nums"
        >{{ matches.length }} 项{{ loading ? " · 加载中" : "" }}</span
      >
    </div>
    <div
      ref="results"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pb-2 sm:px-3"
    >
      <button
        type="button"
        v-for="(item, i) in matches"
        :key="item.url + item.description"
        data-search-result
        :data-active="i === index ? '' : undefined"
        class="group flex w-full items-center gap-3 rounded-[13px] px-2.5 py-1.5 text-left hover:bg-ink/6 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent data-[active]:bg-accent-soft data-[active]:text-accent"
        @click="go(item)"
      >
        <AppIcon v-if="item.app" :app="item.app" class="[--rx-app-icon-size:34px]" />
        <span
          v-else
          class="grid size-[34px] shrink-0 place-items-center rounded-[10px] bg-ink/7 text-ink-soft"
        >
          <component :is="resultIcons[item.kind]" :size="17" aria-hidden="true" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-medium" :title="item.name">{{ item.name }}</span>
          <span class="block truncate text-[11px] text-ink-soft" :title="item.description">{{
            item.description
          }}</span>
        </span>
        <ArrowUpRight
          :size="15"
          class="shrink-0 text-ink-soft opacity-45 group-data-[active]:text-accent group-data-[active]:opacity-100"
          aria-hidden="true"
        />
      </button>
      <div
        v-if="!matches.length"
        class="grid h-full min-h-24 place-content-center gap-2 text-center text-ink-soft"
      >
        <Search :size="24" class="mx-auto opacity-60" aria-hidden="true" />
        <p class="text-sm">{{ loading ? "正在加载本地数据…" : "没有匹配的结果" }}</p>
      </div>
    </div>
    <footer
      class="flex min-h-10 shrink-0 items-center justify-between gap-3 border-t border-line/80 px-4 text-[11px] text-ink-soft"
    >
      <span v-if="warning" class="truncate text-ochre" :title="warning">{{ warning }}</span>
      <span v-else class="flex items-center gap-2"
        ><kbd class="rounded-md bg-ink/6 px-1.5 py-0.5">↑ ↓</kbd> 选择
        <kbd class="rounded-md bg-ink/6 px-1.5 py-0.5">↵</kbd> 打开</span
      >
      <span class="ml-auto flex shrink-0 items-center gap-1.5"
        ><kbd class="rounded-md bg-ink/6 px-1.5 py-0.5">Esc</kbd> 关闭</span
      >
    </footer>
  </dialog>
</template>
