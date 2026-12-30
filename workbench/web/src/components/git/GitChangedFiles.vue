<script setup lang="ts">
import { Copy, GitCompare, History, Search } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import type { Change } from "@/apiWorkspace";
import AppButton from "@/components/base/AppButton.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import ProjectFileTree from "@/components/ui/ProjectFileTree.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { usePreference } from "@/lib/desktopPreferences";
import GitChangeDiagram from "./GitChangeDiagram.vue";

const props = defineProps<{
  changes: Change[];
  project: string;
  local: boolean;
  rangeLabel: string;
}>();
const emit = defineEmits<{ open: [change: Change, mode: "diff" | "history"] }>();
const { copy } = useDesktopClipboard();
const filter = ref("");
const mode = ref<"graph" | "list">("graph");
const selected = ref("");
const opened = ref(new Set<string>());
const tree = usePreference("ranxin:v5:git:tree", true);
const query = computed(() => filter.value.trim().toLowerCase());
const byPath = computed(() => {
  const matches = new Map<string, Change>();
  for (const change of props.changes) {
    if (`${change.path} ${change.oldPath ?? ""}`.toLowerCase().includes(query.value))
      matches.set(change.path, change);
  }
  return matches;
});
const paths = computed(() => [...byPath.value.keys()]);
const current = computed(() => byPath.value.get(selected.value));
const totals = computed(() => {
  const sum = { added: 0, removed: 0, unknown: 0 };
  for (const change of byPath.value.values()) {
    sum.added += change.added ?? 0;
    sum.removed += change.removed ?? 0;
    if (change.binary || change.added === undefined) sum.unknown++;
  }
  return sum;
});

watch(
  () => props.project,
  (project) => {
    filter.value = "";
    selected.value = "";
    const parts = project.split("/");
    opened.value = new Set([
      ...parts.map((_, i) => parts.slice(0, i + 1).join("/")),
      ...props.changes.flatMap(({ path }) =>
        path.includes("/") ? [path.split("/")[0] ?? ""] : [],
      ),
    ]);
  },
  { immediate: true },
);
function select(path: string) {
  if (byPath.value.has(path)) selected.value = path;
}
function show(mode: "diff" | "history", change = current.value) {
  if (change) emit("open", change, mode);
}
function fileMenu(path: string): ContextAction[] {
  const change = byPath.value.get(path);
  if (!change) return [];
  return [
    { id: "diff", label: "查看文件差异", icon: GitCompare, select: () => show("diff", change) },
    { id: "history", label: "查看文件历史", icon: History, select: () => show("history", change) },
    {
      id: "copy-path",
      label: "复制文件路径",
      icon: Copy,
      separatorBefore: true,
      select: () => {
        void copy(path);
      },
    },
  ];
}
function label(change?: Change) {
  if (!change) return "";
  const s = change.status;
  if (s === "??") return "未跟踪";
  if (s.includes("U") || s === "AA" || s === "DD") return "冲突";
  if (s.includes("R")) return "重命名";
  if (s.includes("D")) return "删除";
  if (s.includes("A")) return "新增";
  return "修改";
}
function areas(change?: Change) {
  if (!props.local || !change || change.status === "??") return "";
  return [change.status[0] !== " " ? "已暂存" : "", change.status[1] !== " " ? "未暂存" : ""]
    .filter(Boolean)
    .join(" · ");
}
</script>
<template>
  <section aria-label="变更文件" class="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
    <div
      class="flex min-w-0 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-1.5"
    >
      <div class="flex min-w-32 flex-1 items-center gap-2">
        <Search :size="16" class="shrink-0 text-ink-soft" />
        <input
          v-model="filter"
          type="search"
          aria-label="筛选文件"
          placeholder="搜索文件名或路径"
          class="w-full min-w-0 rounded-md bg-paper px-2 py-1 text-[13px]"
        >
      </div>
      <fieldset class="segmented shrink-0">
        <legend class="sr-only">文件视图</legend>
        <AppButton
          variant="segment"
          size="sm"
          :aria-pressed="mode === 'graph'"
          @click="mode = 'graph'"
        >
          节点图
        </AppButton>
        <AppButton
          variant="segment"
          size="sm"
          :aria-pressed="mode === 'list'"
          @click="mode = 'list'"
        >
          列表
        </AppButton>
      </fieldset>
      <AppButton
        variant="secondary"
        size="sm"
        v-if="mode === 'list'"
        :aria-pressed="tree"
        @click="tree = !tree"
      >
        {{ tree ? "按目录" : "平铺" }}
      </AppButton>
      <span class="shrink-0 text-xs text-ink-soft">{{ paths.length }} 个文件</span>
    </div>
    <div
      class="flex shrink-0 flex-wrap gap-x-3 border-b border-line px-3 py-1.5 text-xs text-ink-soft"
    >
      <span class="truncate" :title="rangeLabel">{{ rangeLabel }}</span>
      <span class="font-mono text-emerald-600">+{{ totals.added }}</span>
      <span class="font-mono text-red-500">−{{ totals.removed }}</span>
      <span v-if="totals.unknown">{{ totals.unknown }} 项未计行数</span>
    </div>
    <p v-if="!paths.length" class="flex-1 p-8 text-center text-sm text-ink-soft">
      {{ query ? "没有匹配的文件" : "当前范围内没有变更" }}
    </p>
    <GitChangeDiagram
      v-else-if="mode === 'graph'"
      v-model:opened="opened"
      :paths="paths"
      :expanded="!!query"
      :context="project + '/' + rangeLabel + '/' + query"
      :selected="selected"
      :status="(path) => label(byPath.get(path))"
      :file-menu="fileMenu"
      @select="select"
    />
    <div v-else class="min-h-0 flex-1 overflow-auto overscroll-contain p-2">
      <ProjectFileTree
        v-model:opened="opened"
        :paths="paths"
        :flat="!tree"
        :expand="!!query"
        :file-menu="fileMenu"
        @open="select"
      >
        <template #subtitle="{ path }">
          <span
            v-if="byPath.get(path)?.oldPath"
            class="block truncate font-mono text-xs text-ink-soft"
            :title="byPath.get(path)?.oldPath"
          >
            原路径：{{ byPath.get(path)?.oldPath }}
          </span>
        </template>
        <template #suffix="{ path }">
          <span class="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 text-xs text-accent">{{
            label(byPath.get(path))
          }}</span>
          <span
            v-if="areas(byPath.get(path))"
            class="hidden shrink-0 text-xs text-ink-soft @min-[560px]/app:inline"
          >
            {{ areas(byPath.get(path)) }}
          </span>
          <span
            v-if="byPath.get(path)?.added !== undefined && !byPath.get(path)?.binary"
            class="shrink-0 font-mono text-xs whitespace-nowrap"
          >
            <span class="text-emerald-600">+{{ byPath.get(path)?.added }}</span>
            <span class="text-red-500"> −{{ byPath.get(path)?.removed }}</span>
          </span>
        </template>
      </ProjectFileTree>
    </div>
    <section
      v-if="current"
      aria-label="文件变更摘要"
      class="max-h-[45%] shrink-0 overflow-auto border-t border-line bg-surface px-3 py-2"
    >
      <div class="flex flex-wrap items-center gap-2">
        <strong class="min-w-0 flex-1 truncate font-mono text-[13px]" :title="current.path">{{
          current.path
        }}</strong>
        <AppButton variant="secondary" class="shrink-0" @click="show('history')">
          <History :size="14" />文件历史
        </AppButton>
        <AppButton variant="primary" class="shrink-0" @click="show('diff')">
          <GitCompare :size="14" />查看变更
        </AppButton>
      </div>
      <p class="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-soft">
        <span>{{ label(current) }}</span><span v-if="areas(current)">{{ areas(current) }}</span>
        <template v-if="!current.binary && current.added !== undefined">
          <span class="text-emerald-600">+{{ current.added }}</span
          ><span class="text-red-500">−{{ current.removed }}</span>
        </template>
        <span v-if="current.binary">二进制文件</span>
      </p>
      <p v-if="current.oldPath" class="mt-1 break-all font-mono text-xs text-ink-soft">
        原路径：{{ current.oldPath }}
      </p>
    </section>
  </section>
</template>
