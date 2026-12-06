<script setup lang="ts">
import { computed } from "vue";
import { usePromptActions } from "../composables/usePromptActions";
import type { HighlightSegmentType } from "../types";
import { highlightSegments } from "../utils/promptHighlight";

const props = withDefaults(
  defineProps<{
    text: string;
    warning?: string;
    emptyHint?: string;
  }>(),
  { warning: "", emptyHint: "请先完成左侧构建" },
);

const { copyText, createResult, needsScene, goSceneManager } = usePromptActions(() => props.text);

const segments = computed(() => highlightSegments(props.text));
const isEmpty = computed(() => !props.text.trim());

function segmentClass(type: HighlightSegmentType): string {
  if (type === "head") return "text-gold font-semibold";
  if (type === "src1") return "rounded-sm bg-ink/10 px-0.5 text-ink";
  if (type === "src2") return "rounded-sm bg-gold/15 px-0.5 text-gold";
  if (type === "list") return "text-sky";
  return "";
}
</script>

<template>
  <section class="glass-card flex min-h-0 flex-col p-4">
    <div class="mb-3 flex items-center gap-2">
      <h3 class="font-serif text-sm font-semibold text-ink">结果提示词</h3>
      <span class="rounded-button bg-gold/10 px-1.5 py-0.5 font-mono text-[10px] text-gold">
        LIVE
      </span>
      <span class="ml-auto font-mono text-[10px] text-ink-mute">{{ text.length }} 字</span>
    </div>

    <div
      class="min-h-48 flex-1 overflow-auto whitespace-pre-wrap break-words rounded-button border border-gold-line/50 bg-paper-soft/70 p-3 font-mono text-xs leading-relaxed text-ink-dim"
    >
      <span v-for="(segment, index) in segments" :key="index" :class="segmentClass(segment.type)">{{
        segment.text
      }}</span>
    </div>

    <p v-if="warning" class="mt-2 text-xs text-sakura-deep">{{ warning }}</p>
    <p v-else-if="isEmpty" class="mt-2 text-xs text-ink-mute">{{ emptyHint }}</p>

    <div class="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        class="rounded-button border border-gold-line/70 px-3 py-1.5 text-xs text-ink hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="isEmpty"
        @click="copyText"
      >
        复制
      </button>
      <button
        type="button"
        class="rounded-button border border-gold bg-gold/10 px-3 py-1.5 text-xs text-gold hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="isEmpty"
        @click="createResult"
      >
        创建结果
      </button>
      <button
        v-if="needsScene"
        type="button"
        class="rounded-button border border-sakura/40 px-3 py-1.5 text-xs text-sakura-deep hover:bg-sakura/10"
        @click="goSceneManager"
      >
        去场景管理器
      </button>
    </div>
    <p class="mt-2 text-xs text-ink-mute">
      创建结果会打开场景表单并预填这段提示词，由你选择归属场景。
    </p>
  </section>
</template>
