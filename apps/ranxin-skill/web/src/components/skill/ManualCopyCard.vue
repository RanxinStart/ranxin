<script setup lang="ts">
import { X } from "@lucide/vue";
import { onMounted, ref } from "vue";

defineProps<{ text: string }>();
const emit = defineEmits<{ close: [] }>();
const area = ref<HTMLTextAreaElement | null>(null);

onMounted(() => {
  area.value?.focus();
  area.value?.select();
});
</script>

<template>
  <section
    class="surface-panel fixed right-4 bottom-20 z-[65] w-[min(28rem,calc(100vw-2rem))] p-4 shadow-2xl sm:right-6"
    aria-label="手动复制使用指令"
  >
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold">手动复制使用指令</h2>
      <button
        type="button"
        class="rounded-md p-1 text-muted hover:bg-soft"
        aria-label="关闭手动复制窗口"
        @click="emit('close')"
      >
        <X :size="16" />
      </button>
    </div>
    <p class="mt-1.5 text-xs leading-5 text-muted">
      浏览器拒绝了自动剪贴板访问，请复制下方文本后粘贴给 Agent。
    </p>
    <textarea
      ref="area"
      :value="text"
      readonly
      rows="9"
      class="mt-3 w-full rounded-xl border border-line bg-canvas p-3 font-mono text-xs leading-5 text-ink"
    />
    <div class="mt-3 flex justify-end gap-2 text-xs">
      <button
        type="button"
        class="rounded-lg border border-line px-3 py-1.5 hover:bg-soft"
        @click="area?.select()"
      >
        全选文本
      </button>
      <button
        type="button"
        class="rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-ink"
        @click="emit('close')"
      >
        完成
      </button>
    </div>
  </section>
</template>
