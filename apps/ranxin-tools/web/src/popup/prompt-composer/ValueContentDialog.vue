<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { ref } from "vue";

const props = defineProps<{
  name: string;
  content: string;
  readonly?: boolean;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();
const text = ref(props.content);

function save(): void {
  confirm(text.value);
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    aria-label="值内容编辑"
    class="fixed inset-0 z-[9999] flex items-center justify-center bg-ink/30 p-4 backdrop-blur-md animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div class="dialog-box flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden">
      <header class="flex items-center gap-3 border-b border-gold-line/50 px-5 py-4">
        <div>
          <h2 class="font-serif text-base font-semibold text-ink">{{ name }}</h2>
          <p class="mt-0.5 font-mono text-[10px] text-ink-mute">
            {{ text.length }} 字 · {{ readonly ? "只读查看" : "可编辑，内容会用于结果拼接" }}
          </p>
        </div>
        <button
          type="button"
          class="ml-auto text-sm text-ink-mute hover:text-ink"
          aria-label="关闭"
          @click="close(undefined)"
        >
          ×
        </button>
      </header>

      <textarea
        v-model="text"
        class="min-h-[45vh] flex-1 resize-none overflow-y-auto bg-paper-soft/60 p-5 font-mono text-xs leading-relaxed text-ink outline-none"
        :readonly="readonly"
        spellcheck="false"
        placeholder="这个值对应的提示词正文，可以写很长……"
      />

      <footer class="flex items-center justify-end gap-2 border-t border-gold-line/50 px-5 py-3">
        <button
          type="button"
          class="rounded-button border border-gold-line/70 px-4 py-1.5 text-xs text-ink-dim hover:border-gold hover:text-gold"
          @click="close(undefined)"
        >
          {{ readonly ? "关闭" : "取消" }}
        </button>
        <button
          v-if="!readonly"
          type="button"
          class="rounded-button border border-gold bg-gold/10 px-4 py-1.5 text-xs text-gold hover:bg-gold/20"
          @click="save"
        >
          保存
        </button>
      </footer>
    </div>
  </div>
</template>
