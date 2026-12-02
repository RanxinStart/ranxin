<script setup lang="ts">
import { computed } from "vue";
import { highlightSource } from "@/lib/source-highlight";

const props = defineProps<{ source: string; language: "json" | "svg" }>();

const highlighted = computed(() => highlightSource(props.source, props.language));
const lineNumbers = computed(() => {
  const count = Math.min(20000, props.source.split(/\r\n|\r|\n/).length);
  return Array.from({ length: count }, (_, index) => index + 1).join("\n");
});

const tones = {
  plain: "text-ink",
  key: "text-[#6841a5]",
  string: "text-[#137269]",
  number: "text-[#164da5]",
  literal: "text-[#935421]",
  punctuation: "text-ink-soft",
  tag: "text-[#174f9a]",
  comment: "text-ink-soft italic",
};
</script>

<template>
  <p v-if="highlighted.limited" class="border-b border-line px-4 py-2 text-xs text-ink-soft">
    仅高亮前段，完整源码仍可查看与复制。
  </p>
  <section
    class="flex min-h-0 flex-1 overflow-auto bg-white font-mono text-xs leading-6 sm:text-[13px]"
    aria-label="源码"
  >
    <div
      class="sticky left-0 z-10 shrink-0 whitespace-pre select-none border-r border-line bg-paper px-3 py-3 text-right font-mono text-ink-soft"
      aria-hidden="true"
      v-text="lineNumbers"
    />
    <code class="block min-w-max p-3 font-mono whitespace-pre tab-4"
      ><span v-for="token in highlighted.tokens" :key="token.offset" :class="tones[token.tone]">{{
        token.text
      }}</span></code
    >
  </section>
</template>
