<script setup lang="ts">
import { X } from "@lucide/vue";

defineProps<{ text: string }>();
const emit = defineEmits<{
  (e: "update:text", value: string): void;
  (e: "save"): void;
  (e: "close"): void;
}>();
</script>

<template>
  <div
    role="dialog"
    aria-modal="true"
    aria-label="编辑内容"
    tabindex="-1"
    class="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm"
    @click.self="emit('close')"
    @keydown.esc="emit('close')"
  >
    <div
      class="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-black/5"
    >
      <header class="flex items-center gap-3">
        <h2 class="text-base font-semibold text-slate-800">编辑内容</h2>
        <span class="text-xs text-slate-400">{{ text.length }} 字</span>
        <button
          type="button"
          aria-label="关闭编辑框"
          class="ml-auto text-slate-400 hover:text-slate-700"
          @click="emit('close')"
        >
          <X :size="18" />
        </button>
      </header>
      <textarea
        :value="text"
        class="mt-4 h-[45vh] min-h-56 flex-none resize-none rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono text-sm leading-7 text-slate-800 outline-none focus:border-emerald-400"
        spellcheck="false"
        placeholder="这个值对应的提示词正文，可以写很长……"
        @input="emit('update:text', ($event.target as HTMLTextAreaElement).value)"
      />
      <footer class="mt-4 flex items-center justify-end gap-2">
        <button
          type="button"
          class="rounded-xl px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
          @click="emit('close')"
        >
          取消
        </button>
        <button
          type="button"
          class="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          @click="emit('save')"
        >
          保存
        </button>
      </footer>
    </div>
  </div>
</template>
