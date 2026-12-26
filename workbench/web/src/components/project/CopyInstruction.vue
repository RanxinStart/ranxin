<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { withDesktopEndpoint } from "@/components/services/api";
import { copyText } from "@/lib/copyText";

const props = withDefaults(
  defineProps<{
    label: string;
    instruction: string;
    buttonClass?: string;
    includeDesktopEndpoint?: boolean;
  }>(),
  { includeDesktopEndpoint: true },
);
const result = ref<"idle" | "ok" | "error">("idle");
const request = computed(() =>
  props.includeDesktopEndpoint ? withDesktopEndpoint(props.instruction) : props.instruction,
);
const { start, stop } = useTimeoutFn(
  () => {
    result.value = "idle";
  },
  2400,
  { immediate: false },
);
watch(
  () => request.value,
  () => {
    stop();
    result.value = "idle";
  },
);
async function copy() {
  const text = request.value;
  if (!text) return;
  stop();
  const copied = await copyText(text, () => request.value === text);
  if (text !== request.value) return;
  result.value = copied ? "ok" : "error";
  if (copied) start();
}
defineExpose({ copy });
</script>
<template>
  <div class="min-w-0 max-w-full">
    <button
      type="button"
      :class="buttonClass ?? 'btn-quiet'"
      :title="request"
      :aria-label="result === 'ok' ? '已复制，未发送 · ' + label : '复制 AI 指令 · ' + label"
      @click="copy"
    >
      <Copy class="shrink-0" :size="16" aria-hidden="true" />
      {{ result === "ok" ? "已复制，未发送" : label }}
    </button>
    <p v-if="result === 'error'" class="mt-2 text-xs text-ochre" role="alert">
      复制失败，请手动复制下方指令。<span
        class="mt-1 block select-all break-all rounded-lg bg-paper p-2 text-ink"
        >{{
          request
        }}</span
      >
    </p>
  </div>
</template>
