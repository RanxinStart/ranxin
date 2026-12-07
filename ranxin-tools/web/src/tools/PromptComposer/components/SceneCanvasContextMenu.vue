<script setup lang="ts">
import { Combine, ListFilter, TextWrap } from "@lucide/vue";
import { onClickOutside, useEventListener, useWindowSize } from "@vueuse/core";
import { ref } from "vue";
import type { SceneEffectKind } from "../types";

const props = defineProps<{ x: number; y: number }>();
const emit = defineEmits<{ addEffect: [kind: SceneEffectKind]; close: [] }>();
const menu = ref<HTMLElement | null>(null);
const { width, height } = useWindowSize();
onClickOutside(menu, () => emit("close"));
useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if (event.key === "Escape") emit("close");
});

const items: Array<{ kind: SceneEffectKind; label: string; hint: string; icon: typeof TextWrap }> =
  [
    { kind: "no-wrap", label: "场景文字不换行", hint: "值内换行改空格", icon: TextWrap },
    { kind: "dedupe-lines", label: "去除重复行", hint: "逐行去重", icon: ListFilter },
    { kind: "merge-spaces", label: "合并相邻空格", hint: "连续空格归一", icon: Combine },
  ];

function choose(kind: SceneEffectKind) {
  emit("addEffect", kind);
  emit("close");
}
</script>

<template>
  <div
    ref="menu"
    role="menu"
    aria-label="画布操作"
    class="fixed z-[9999] w-64 rounded-2xl border border-black/10 bg-white/90 p-1.5 text-slate-700 shadow-2xl ring-1 ring-black/5 backdrop-blur-2xl"
    :style="{
      left: `${Math.max(4, Math.min(props.x, width - 268))}px`,
      top: `${Math.max(4, Math.min(props.y, height - 160))}px`,
      boxShadow: '0 18px 48px rgba(15,23,42,.28), 0 2px 8px rgba(15,23,42,.12)',
    }"
  >
    <p class="px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
      添加效果器
    </p>
    <button
      v-for="item in items"
      :key="item.kind"
      type="button"
      role="menuitem"
      class="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition hover:bg-[#0a84ff] hover:text-white focus:bg-[#0a84ff] focus:text-white focus:outline-none"
      @click="choose(item.kind)"
    >
      <component :is="item.icon" :size="16" class="shrink-0" />
      <span class="flex-1">{{ item.label }}</span>
      <span class="text-[11px] opacity-60">{{ item.hint }}</span>
    </button>
  </div>
</template>
