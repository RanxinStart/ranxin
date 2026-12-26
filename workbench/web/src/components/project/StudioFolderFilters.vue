<script setup lang="ts">
import { computed } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { compareVersionKeys } from "@/lib/format";
import { STATUS_OPTIONS } from "@/lib/status";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

const props = defineProps<{
  projects: readonly ProjectSummary[];
  archive?: boolean;
  filtered?: boolean;
}>();
const emit = defineEmits<{ clear: [] }>();
const version = defineModel<string>("version", { required: true });
const status = defineModel<"" | ArtifactStatus>("status", { required: true });
const pendingOnly = defineModel<boolean>("pendingOnly", { required: true });
const totals = computed(() =>
  props.projects.reduce(
    (counts, project) => {
      counts.artifacts += project.artifactCount;
      counts.snapshots += project.snapshotCount;
      counts.pending += project.pendingCount;
      counts.status[project.status] += 1;
      return counts;
    },
    {
      artifacts: 0,
      snapshots: 0,
      pending: 0,
      status: { draft: 0, selected: 0, archived: 0, discarded: 0 },
    },
  ),
);
const statusOptions = [
  { value: "" as const, label: "全部" },
  ...STATUS_OPTIONS.filter(({ value }) => value !== "archived"),
];
const versionOptions = computed(() => {
  const options = new Map<string, string>();
  for (const project of props.projects) {
    for (const entry of project.versions) options.set(entry.key, entry.label);
  }
  return [...options.entries()]
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => compareVersionKeys(a.value, b.value));
});
const chip =
  "rounded-full border border-transparent px-2.5 py-1.5 text-xs hover:bg-surface/75 aria-pressed:bg-accent-soft aria-pressed:text-accent disabled:opacity-50";
</script>
<template>
  <div class="flex flex-col gap-2 rounded-[18px] bg-ink/5 px-2.5 py-2 text-xs text-ink-soft">
    <div class="flex min-h-6 flex-wrap items-center justify-between gap-1">
      <p>
        {{ projects.length }} 个{{ archive ? "归档" : "" }}项目 ·
        {{ totals.artifacts }} 件资源 · {{ totals.snapshots }} 份快照
      </p>
      <button
        v-if="filtered"
        type="button"
        class="rounded-full px-2 py-1 text-accent hover:bg-accent-soft"
        @click="emit('clear')"
      >
        清除筛选
      </button>
    </div>
    <fieldset v-if="!archive" class="flex flex-wrap items-center gap-1" aria-label="按任务状态筛选">
      <button
        v-for="item in statusOptions"
        :key="item.value"
        type="button"
        :class="chip"
        :aria-pressed="status === item.value"
        @click="status = item.value"
      >
        {{ item.label }}
        <span v-if="item.value" class="text-[10px] opacity-75">{{
          totals.status[item.value]
        }}</span>
      </button>
    </fieldset>
    <div class="flex flex-wrap items-center gap-2">
      <SearchSelect
        v-model="version"
        size="compact"
        aria-label="按版本筛选"
        :options="[{ value: '', label: '全部版本' }, ...versionOptions]"
        :disabled="!versionOptions.length && !version"
      />
      <button
        type="button"
        :class="chip"
        :aria-pressed="pendingOnly"
        :disabled="!totals.pending && !pendingOnly"
        @click="pendingOnly = !pendingOnly"
      >
        仅待落盘 · {{ totals.pending }}
      </button>
    </div>
  </div>
</template>
