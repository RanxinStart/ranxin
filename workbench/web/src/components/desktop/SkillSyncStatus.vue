<script setup lang="ts">
import { AlertCircle, CheckCircle2, CloudDownload, X } from "@lucide/vue";
import type { SkillSyncState } from "@shared/local-skills";
import { computed } from "vue";
import AppButton from "@/components/base/AppButton.vue";

const props = defineProps<{ state: SkillSyncState | null; error: string }>();
const shown = defineModel<boolean>({ required: true });
const running = computed(() => props.state?.status === "running");
const issues = computed(
  () =>
    props.state?.items.filter((item) => item.outcome === "skipped" || item.outcome === "failed") ??
    [],
);
const hasIssues = computed(
  () =>
    !!props.error ||
    !!props.state?.notice ||
    issues.value.length > 0 ||
    props.state?.status === "failed",
);
const percent = computed(() =>
  props.state?.total
    ? Math.min(100, Math.round((props.state.processed / props.state.total) * 100))
    : 0,
);
</script>
<template>
  <section
    v-if="shown && (error || (state && state.status !== 'idle'))"
    class="max-h-[45%] shrink-0 overflow-y-auto border-b border-line bg-paper/75 px-3 py-2"
    data-skill-sync-status
  >
    <div class="flex items-start gap-2">
      <component
        :is="running ? CloudDownload : hasIssues ? AlertCircle : CheckCircle2"
        :size="16"
        class="mt-0.5 shrink-0"
        :class="hasIssues ? 'text-ochre' : 'text-accent'"
      />
      <div class="min-w-0 flex-1">
        <p class="text-xs font-semibold">
          {{
            running
              ? "正在同步线上技能"
              : state?.status === "failed" || error
                ? "同步遇到问题"
                : issues.length
                  ? "同步完成，有跳过或失败"
                  : "同步完成"
          }}
        </p>
        <p
          v-if="state && state.status !== 'idle'"
          class="mt-0.5 text-[11px] leading-4 text-ink-soft"
        >
          {{ state.processed }} / {{ state.total }} 项<span v-if="state.current">
            · {{ state.current }}</span
          >
        </p>
      </div>
      <AppButton
        v-if="!running"
        variant="ghost"
        size="sm"
        icon-label="收起同步结果"
        @click="shown = false"
        ><X :size="14" /></AppButton
      >
    </div>
    <div
      v-if="running"
      class="mt-2 h-1.5 overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-label="技能同步进度"
      :aria-valuenow="percent"
      aria-valuemin="0"
      aria-valuemax="100"
    >
      <div
        class="h-full rounded-full bg-accent transition-[width]"
        :style="{ width: percent + '%' }"
      />
    </div>
    <p v-if="state && state.total" class="mt-2 text-[11px] leading-4 text-ink-soft">
      新增 {{ state.copied }} · 更新 {{ state.updated }} · 未变 {{ state.unchanged }} · 跳过
      {{ state.skipped }} · 失败 {{ state.failed }}
    </p>
    <p v-if="error || state?.notice" role="status" class="mt-1 text-xs leading-5 text-ochre">
      {{ error || state?.notice }}
    </p>
    <details v-if="issues.length" class="mt-2 text-xs">
      <summary class="cursor-pointer text-ink-soft">
        查看跳过及失败的技能（{{ issues.length }}）
      </summary>
      <ul class="mt-1 space-y-1.5">
        <li
          v-for="item in issues"
          :key="item.name"
          class="break-words text-[11px] leading-4 text-ink-soft"
        >
          {{ item.name }} · {{ item.reason }}
        </li>
      </ul>
    </details>
  </section>
</template>
