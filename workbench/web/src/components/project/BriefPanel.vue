<script setup lang="ts">
import MarkdownBody from "@/components/markdown/MarkdownBody.vue";
import { formatDateTime } from "@/lib/format";

defineProps<{
  content: string;
  projectId: string;
  historical: boolean;
  recordedAt?: string;
}>();
</script>

<template>
  <section class="min-w-0 overflow-hidden">
    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-line px-1 py-2">
      <p class="text-xs font-medium text-ink-soft">任务说明</p>
      <span class="font-mono text-[10px]" :class="historical ? 'text-ochre' : 'text-accent'">
        <template v-if="historical"
          >快照原文 · {{ recordedAt ? formatDateTime(recordedAt) : "" }}</template
        >
        <template v-else>当前说明 · 非历史快照</template>
      </span>
    </div>
    <div class="px-1 py-3">
      <MarkdownBody v-if="content.trim()" :source="content" :project-id="projectId" />
      <p v-else class="text-xs text-ink-soft">
        {{ historical ? "这份快照没有记录任务说明。" : "任务说明为空。" }}
      </p>
    </div>
  </section>
</template>
