<script setup lang="ts">
import { computed } from "vue";
import { highlightSource, type SourceLanguage } from "@/lib/source-highlight";

const props = defineProps<{ source: string; language: SourceLanguage }>();

const highlighted = computed(() => highlightSource(props.source, props.language));
const lineCount = computed(() => props.source.split(/\r\n|\r|\n/).length);
const lineNumbers = computed(() => {
  const count = Math.min(20000, lineCount.value);
  return Array.from({ length: count }, (_, index) => index + 1).join("\n");
});

const tones = {
  plain: "text-ink",
  key: "text-[#6c36a0] dark:text-[#c3a6f5]",
  string: "text-[#b12d26] dark:text-[#ff9085]",
  number: "text-[#245aa5] dark:text-[#a1b9ff]",
  literal: "text-[#99521d] dark:text-[#efb071]",
  punctuation: "text-ink-soft",
  tag: "text-[#176594] dark:text-[#80c5ed]",
  comment: "text-[#537951] dark:text-[#99b58e] italic",
  keyword: "text-[#a22991] dark:text-[#ec91d6] font-medium",
  heading: "text-[#245aa5] dark:text-[#a1b9ff] font-semibold",
};
</script>

<template>
  <p v-if="highlighted.limited" class="border-b border-line px-4 py-2 text-xs text-ink-soft">
    仅高亮前段，完整源码仍可查看与复制。
  </p>
  <p v-if="lineCount > 20000" class="border-b border-line px-4 py-2 text-xs text-ink-soft">
    仅显示前 20,000 行行号，源码仍完整。
  </p>
  <section
    data-text-source
    class="flex min-h-0 flex-1 overflow-auto bg-surface font-mono text-xs leading-6 sm:text-[13px]"
    aria-label="源码"
  >
    <div
      class="sticky left-0 z-10 shrink-0 whitespace-pre select-none border-r border-line bg-paper px-3 py-3 text-right font-mono text-ink-soft"
      aria-hidden="true"
      v-text="lineNumbers"
    />
    <code class="block min-w-max flex-1 px-4 py-3 font-mono whitespace-pre tab-4"
      ><span v-for="token in highlighted.tokens" :key="token.offset" :class="tones[token.tone]">{{
        token.text
      }}</span></code
    >
  </section>
</template>
