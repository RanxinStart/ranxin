<script setup lang="ts">
import { Check, Copy } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { ref, watch } from "vue";

const props = defineProps<{ label: string; instruction: string }>();
const result = ref<"idle" | "ok" | "error">("idle");
const { start } = useTimeoutFn(
  () => {
    result.value = "idle";
  },
  2400,
  { immediate: false },
);
watch(
  () => props.instruction,
  () => {
    result.value = "idle";
  },
);
async function copy() {
  const text = props.instruction;
  try {
    await navigator.clipboard.writeText(text);
    if (text !== props.instruction) return;
    result.value = "ok";
    start();
  } catch {
    if (text === props.instruction) result.value = "error";
  }
}
</script>
<template>
  <div class="min-w-0 max-w-full">
    <button
      type="button"
      class="btn-quiet"
      :title="instruction"
      :aria-label="'复制 AI 指令 · ' + label"
      @click="copy"
    >
      <component :is="result === 'ok' ? Check : Copy" :size="14" />
      {{ result === "ok" ? "已复制，未发送" : label }}
    </button>
    <p v-if="result === 'error'" class="mt-2 text-xs text-ochre" role="alert">
      复制失败，请手动复制下方指令。<span
        class="mt-1 block select-all break-all rounded-lg bg-paper p-2 text-ink"
        >{{
          instruction
        }}</span
      >
    </p>
  </div>
</template>
