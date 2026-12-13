<script setup lang="ts">
import { FileText, Trash2 } from "@lucide/vue";
import { onClickOutside, useEventListener, useWindowSize } from "@vueuse/core";
import { ref } from "vue";

const props = defineProps<{ x: number; y: number; name: string }>();
const emit = defineEmits<{ view: []; clear: []; close: [] }>();
const menu = ref<HTMLElement | null>(null);
const { width, height } = useWindowSize();
onClickOutside(menu, () => emit("close"));
useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape") emit("close");
});
</script>

<template>
  <div
    ref="menu"
    role="menu"
    :aria-label="`${props.name} 快捷操作`"
    class="fixed z-[9999] w-52 rounded-2xl border border-black/10 bg-white/90 p-1.5 text-slate-700 shadow-2xl ring-1 ring-black/5 backdrop-blur-2xl"
    :style="{
      left: `${Math.max(4, Math.min(props.x, width - 220))}px`,
      top: `${Math.max(4, Math.min(props.y, height - 132))}px`,
      boxShadow: '0 18px 48px rgba(15,23,42,.28), 0 2px 8px rgba(15,23,42,.12)',
    }"
  >
    <p class="truncate px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
      {{ props.name }}
    </p>
    <button
      type="button"
      role="menuitem"
      class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-[#0a84ff] hover:text-white focus:bg-[#0a84ff] focus:text-white focus:outline-none"
      @click="emit('view')"
    >
      <FileText :size="15" />查看完整内容
    </button>
    <button
      type="button"
      role="menuitem"
      class="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm text-rose-600 hover:bg-rose-500 hover:text-white focus:bg-rose-500 focus:text-white focus:outline-none"
      @click="emit('clear')"
    >
      <Trash2 :size="15" />从预览移除
    </button>
  </div>
</template>
