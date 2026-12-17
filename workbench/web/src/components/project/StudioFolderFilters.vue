<script setup lang="ts">
import { computed } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { compareVersionKeys } from "@/lib/format";
import { STATUS_CLASSES, STATUS_OPTIONS } from "@/lib/status";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

const props = defineProps<{ projects: readonly ProjectSummary[] }>();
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
const versionOptions = computed(() => {
  const options = new Map<string, string>();
  for (const project of props.projects) {
    for (const entry of project.versions) options.set(entry.key, entry.label);
  }
  return [...options.entries()]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => compareVersionKeys(a.key, b.key));
});
</script>
<template>
  <div
    class="mb-5 flex flex-wrap items-center gap-2 rounded-2xl bg-surface/45 p-3 text-xs text-ink-soft"
  >
    <span class="w-full">
      {{ projects.length }}
      个项目 · {{ totals.artifacts }} 件资源 · {{ totals.snapshots }} 份快照
    </span>
    <SearchSelect
      v-model="version"
      size="compact"
      aria-label="按版本筛选"
      :options="[
        { value: '', label: '全部版本' },
        ...versionOptions.map((v) => ({ value: v.key, label: v.label })),
      ]"
    />
    <button
      type="button"
      :aria-pressed="pendingOnly"
      :disabled="!totals.pending"
      class="rounded-full px-2 py-1 enabled:hover:bg-paper aria-pressed:bg-accent-soft aria-pressed:text-accent"
      @click="pendingOnly = !pendingOnly"
    >
      {{ totals.pending }} 待落盘
    </button>
    <fieldset class="flex flex-wrap gap-1" aria-label="按任务状态筛选">
      <button
        v-for="item in STATUS_OPTIONS"
        :key="item.value"
        class="rounded-full border border-transparent px-2 py-1 hover:border-ink-soft aria-pressed:border-current"
        :class="STATUS_CLASSES[item.value]"
        type="button"
        :aria-pressed="status === item.value"
        @click="status = status === item.value ? '' : item.value"
      >
        {{ item.label }} {{ totals.status[item.value] }}
      </button>
    </fieldset>
  </div>
</template>
