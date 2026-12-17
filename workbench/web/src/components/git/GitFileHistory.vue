<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  GitCommitHorizontal,
  GitCompare,
  Layers,
} from "@lucide/vue";
import type { FileCommit, FileHistory } from "@shared/git-file-history";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { errorMessage } from "@/api";
import {
  type Change,
  fileCommitPatch,
  fileHistoryOf,
  patchOf,
  type Selection,
} from "@/apiWorkspace";
import AppButton from "@/components/base/AppButton.vue";
import GitFileDiff from "./GitFileDiff.vue";

const props = defineProps<{
  change: Change;
  selection: Selection & { area: string };
  refName: string;
  trackedPath: string;
  hasComparison: boolean;
}>();
const emit = defineEmits<{ close: [] }>();
const graph = ref<HTMLElement>();
const back = ref<InstanceType<typeof AppButton>>();
onMounted(() => back.value?.focus());
const readChange = ref<InstanceType<typeof AppButton>>();
const history = ref<FileHistory>();
const busy = ref(false);
const error = ref("");
const retry = ref(0);
const selected = ref("");
const showing = ref<Change>();
const patch = ref<{ lines: string[]; truncated: boolean }>();
const patchError = ref("");
let diffSequence = 0;
const rangeId = "current-range";
const rangeLabel = computed(() =>
  props.selection.base
    ? "当前版本对比"
    : ({ index: "已暂存改动", worktree: "未暂存改动" }[
        props.selection.area as "index" | "worktree"
      ] ?? "工作区改动"),
);
const nodes = computed(() => [
  ...(props.hasComparison
    ? [
        {
          id: rangeId,
          title: rangeLabel.value,
          subtitle: props.selection.base ? "所选版本范围" : "尚未提交",
        },
      ]
    : []),
  ...(history.value?.commits ?? []).map((c) => ({
    id: c.id,
    title: c.title || "无提交说明",
    subtitle: `${c.date.slice(0, 10)} · ${c.id.slice(0, 7)}`,
  })),
]);
const commit = computed(() => history.value?.commits.find((c) => c.id === selected.value));
const gap = computed(() => {
  const commits = new Map(history.value?.commits.map((item) => [item.id, item]));
  return nodes.value.map((node, index) => {
    const adjacent = nodes.value[index + 1];
    return !!adjacent && !commits.get(node.id)?.parents.includes(adjacent.id);
  });
});
const dateLabel = computed(() => {
  if (!commit.value) return "";
  const date = new Date(commit.value.date);
  return Number.isNaN(date.valueOf())
    ? commit.value.date
    : date.toLocaleString("zh-CN", { hour12: false });
});
const statusLabel = (item: FileCommit) =>
  ({ A: "新增", D: "删除", R: "重命名", C: "复制", T: "类型变化" })[
    item.status as "A" | "D" | "R" | "C" | "T"
  ] ?? "修改";

watch(
  [() => props.trackedPath, () => props.refName, retry],
  async ([path, refName], _, onCleanup) => {
    const abort = new AbortController();
    onCleanup(() => abort.abort());
    busy.value = true;
    history.value = undefined;
    selected.value = props.hasComparison ? rangeId : "";
    error.value = "";
    try {
      const result = await fileHistoryOf(path, refName, abort.signal);
      if (abort.signal.aborted) return;
      history.value = result;
      if (!selected.value) selected.value = result.commits[0]?.id ?? "";
    } catch (e) {
      if (!abort.signal.aborted) error.value = errorMessage(e);
    } finally {
      if (!abort.signal.aborted) busy.value = false;
    }
  },
  { immediate: true },
);
function move(direction: number) {
  const surface = graph.value;
  if (surface) surface.scrollBy({ left: direction * Math.max(250, surface.clientWidth * 0.75) });
}
async function viewChange() {
  if (!selected.value || showing.value) return;
  const id = ++diffSequence;
  const node = commit.value;
  showing.value = node
    ? { path: node.path, status: node.status, oldPath: node.oldPath }
    : props.change;
  patch.value = undefined;
  patchError.value = "";
  if (showing.value.binary) return;
  try {
    const result = node
      ? await fileCommitPatch(props.trackedPath, history.value?.revision ?? props.refName, node.id)
      : await patchOf(props.selection, props.change.path);
    if (id === diffSequence) patch.value = result;
  } catch (e) {
    if (id === diffSequence) patchError.value = errorMessage(e);
  }
}
function closeChange() {
  diffSequence++;
  showing.value = undefined;
  void nextTick(() => readChange.value?.focus());
}
</script>
<template>
  <section
    v-show="!showing"
    aria-label="文件历史"
    @keydown.esc.stop="emit('close')"
    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface"
  >
    <div class="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2">
      <AppButton variant="secondary" ref="back" class="shrink-0" @click="emit('close')">
        <ArrowLeft :size="15" />返回变更文件
      </AppButton>
      <strong class="min-w-0 flex-1 truncate font-mono text-[13px]" :title="change.path">{{
        change.path
      }}</strong>
    </div>
    <div
      class="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-1.5 text-xs text-ink-soft"
    >
      <span>文件历史 · 从新到旧</span>
      <span v-if="history"
        >{{ history.commits.length }}
        个提交{{ history.truncated ? " · 仅显示最近记录" : "" }}</span
      >
      <div class="ml-auto flex items-center gap-1" v-if="nodes.length > 1">
        <AppButton variant="ghost" size="sm" icon-label="向左浏览历史" @click="move(-1)">
          <ChevronLeft :size="15" />
        </AppButton>
        <AppButton variant="ghost" size="sm" icon-label="向右浏览历史" @click="move(1)">
          <ChevronRight :size="15" />
        </AppButton>
      </div>
    </div>
    <p v-if="busy" role="status" class="shrink-0 px-3 py-1.5 text-xs text-ink-soft">
      正在读取提交历史…
    </p>
    <p v-else-if="error" role="alert" class="shrink-0 break-words px-3 py-1.5 text-xs text-ochre">
      历史不可用 · {{ error }}
      <button type="button" class="text-accent underline" @click="retry++">重试</button>
    </p>
    <p v-else-if="!history?.commits.length" class="shrink-0 px-3 py-1.5 text-xs text-ink-soft">
      当前版本未找到这个文件的提交记录。
    </p>
    <section
      ref="graph"
      class="map-grid min-h-0 flex-1 overflow-auto bg-paper"
      aria-label="文件提交图"
    >
      <div class="mx-auto flex min-h-full w-max items-center px-5 py-4">
        <template v-for="(node, index) in nodes" :key="node.id">
          <button
            type="button"
            class="flex h-[72px] w-[220px] shrink-0 items-center gap-2.5 rounded-xl border bg-surface px-3 text-left shadow-sm hover:border-accent"
            :class="node.id === selected ? 'border-accent ring-2 ring-accent/25' : 'border-line'"
            :aria-pressed="node.id === selected"
            :title="node.title"
            @click="selected = node.id"
          >
            <span class="shrink-0 rounded-lg bg-accent-soft p-2 text-accent"
              ><component
                :is="node.id === rangeId ? Layers : GitCommitHorizontal"
                :size="17"
              /></span
            >
            <span class="min-w-0">
              <strong class="block truncate text-[13px]">{{ node.title }}</strong>
              <span class="block truncate font-mono text-xs text-ink-soft">{{
                node.subtitle
              }}</span>
            </span>
          </button>
          <svg
            v-if="index + 1 < nodes.length"
            aria-hidden="true"
            width="56"
            height="24"
            class="shrink-0 text-accent"
          >
            <path
              d="M54 12H3"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              :stroke-dasharray="gap[index] ? '4 4' : undefined"
            />
            <path d="M1 12l7-4v8Z" fill="currentColor" />
          </svg>
        </template>
      </div>
    </section>
    <section
      v-if="selected"
      aria-label="节点摘要"
      class="max-h-[48%] shrink-0 overflow-auto border-t border-line bg-surface px-3 py-2.5"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p class="min-w-0 flex-1 break-words text-sm font-semibold">
          {{ commit ? commit.title || "无提交说明" : rangeLabel }}
        </p>
        <AppButton variant="primary" ref="readChange" class="shrink-0" @click="viewChange">
          <GitCompare :size="14" />查看变更<ArrowRight :size="13" />
        </AppButton>
      </div>
      <div v-if="commit" class="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-ink-soft">
        <time :datetime="commit.date">提交时间 {{ dateLabel }}</time>
        <code>{{ commit.id.slice(0, 7) }}</code>
        <span>{{ statusLabel(commit) }}</span>
      </div>
      <p v-else class="mt-1 text-xs text-ink-soft">
        {{
          selection.base
            ? "查看所选两个版本在此文件中的差异。"
            : "本地改动尚未提交，没有 Git 提交时间。"
        }}
      </p>
      <p v-if="commit?.oldPath" class="mt-1 break-all font-mono text-xs text-ink-soft">
        {{ commit.oldPath }} → {{ commit.path }}
      </p>
      <p v-if="gap.some(Boolean)" class="mt-1 text-[11px] text-ink-soft">
        虚线表示两节点不是直接父子提交。
      </p>
    </section>
  </section>
  <GitFileDiff
    v-if="showing"
    :change="showing"
    :patch="patch"
    :error="patchError"
    back-label="返回文件历史"
    @close="closeChange"
    @keydown.esc.stop="closeChange"
  />
</template>
