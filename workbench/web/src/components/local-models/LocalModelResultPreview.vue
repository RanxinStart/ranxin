<script setup lang="ts">
import { Braces, Image, ScanLine } from "@lucide/vue";
import { toRef } from "vue";
import { useModelImageUrl } from "./modelResult";

const props = defineProps<{
  image?: Blob;
  imageMode?: boolean;
  text?: string;
  prose?: boolean;
  thinking?: boolean;
  waiting: string;
  empty: string;
}>();

defineEmits<{ open: [] }>();
const imageUrl = useModelImageUrl(toRef(props, "image"));
</script>

<template>
  <div class="grid min-h-36 min-w-0 content-start" data-model-output-preview>
    <button
      v-if="imageUrl"
      type="button"
      class="grid w-full cursor-zoom-in place-items-center overflow-hidden rounded-xl border border-line bg-paper-deep/60 p-2 text-left motion-safe:transition-colors hover:border-accent/50 focus-visible:outline-2 focus-visible:outline-accent"
      aria-label="在图片查看器中打开结果"
      @click="$emit('open')"
    >
      <img
        :src="imageUrl"
        alt="本次生成的图片"
        class="max-h-[min(58vh,48rem)] max-w-full rounded-md object-contain"
      >
    </button>
    <div
      v-else-if="text !== undefined"
      class="max-w-[84ch] min-w-0 overflow-hidden rounded-xl border border-line bg-paper"
    >
      <pre
        v-if="text"
        class="max-w-[78ch] whitespace-pre-wrap break-words px-4 py-3 text-ink"
        :class="prose ? 'font-sans text-sm leading-7' : 'font-mono text-xs leading-6'"
      >{{ text }}</pre>
      <p v-else class="px-4 py-3 text-sm text-ink-soft">没有符合条件的标签。</p>
    </div>
    <div
      v-else
      class="grid min-h-36 place-content-center justify-items-center gap-2 p-4 text-center"
    >
      <span
        class="grid size-11 place-items-center rounded-xl border border-line bg-paper text-ink-soft"
        :class="thinking && 'text-accent motion-safe:animate-pulse'"
      >
        <ScanLine v-if="thinking" :size="21" aria-hidden="true" />
        <Image v-else-if="imageMode" :size="21" aria-hidden="true" />
        <Braces v-else :size="21" aria-hidden="true" />
      </span>
      <p class="text-sm font-medium text-ink">{{ thinking ? waiting : "等待输出" }}</p>
      <p class="max-w-[28ch] text-xs leading-5 text-ink-soft">{{ empty }}</p>
    </div>
  </div>
</template>
