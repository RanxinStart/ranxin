<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { withDesktopEndpoint } from "@/components/services/api";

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
function copyWithSelection(text: string) {
  const focused = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;left:0;top:0;opacity:0;pointer-events:none";
  document.body.appendChild(field);
  try {
    field.select();
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    field.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }
}

async function copy() {
  const text = request.value;
  if (!text) return;
  stop();
  let copied = false;
  try {
    await navigator.clipboard.writeText(text);
    copied = true;
  } catch {
    if (text !== request.value) return;
    copied = copyWithSelection(text);
  }
  if (text !== request.value) return;
  result.value = copied ? "ok" : "error";
  if (copied) start();
}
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
