<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { usePromptActions } from "@/tools/PromptComposer/composables/usePromptActions";

const props = defineProps<{ text: string; readonly?: boolean }>();

const visible = usePopupVisible();
const { close } = usePopupMethods();
const { copyText, createResult, needsScene, goSceneManager } = usePromptActions(() => props.text);
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    aria-label="结果提示词"
    class="fixed inset-0 z-[9999] flex items-center justify-center bg-ink/30 p-4 backdrop-blur-md animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div class="dialog-box flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden">
      <header class="flex items-center gap-3 border-b border-gold-line/50 px-5 py-4">
        <h2 class="font-serif text-base font-semibold text-ink">结果提示词</h2>
        <span class="font-mono text-[10px] text-ink-mute">仅拼接所选值 · {{ text.length }} 字</span>
        <button
          type="button"
          class="ml-auto text-sm text-ink-mute hover:text-ink"
          aria-label="关闭"
          @click="close(undefined)"
        >
          ×
        </button>
      </header>

      <div
        class="max-h-[55vh] min-h-40 overflow-y-auto whitespace-pre-wrap break-words bg-paper-soft/60 p-5 font-mono text-xs leading-relaxed text-ink"
      >
        {{ text }}
      </div>

      <footer
        v-if="!readonly"
        class="flex flex-wrap items-center gap-2 border-t border-gold-line/50 px-5 py-3"
      >
        <button
          type="button"
          class="rounded-button border border-gold-line/70 px-4 py-1.5 text-xs text-ink-dim hover:border-gold hover:text-gold"
          @click="copyText"
        >
          复制
        </button>
        <button
          type="button"
          class="rounded-button border border-gold bg-gold/10 px-4 py-1.5 text-xs text-gold hover:bg-gold/20"
          @click="createResult"
        >
          创建结果
        </button>
        <button
          v-if="needsScene"
          type="button"
          class="rounded-button border border-sakura/40 px-4 py-1.5 text-xs text-sakura-deep hover:bg-sakura/10"
          @click="goSceneManager"
        >
          去场景管理器
        </button>
        <span class="ml-auto text-[11px] text-ink-mute">创建后会打开场景表单并预填这段提示词</span>
      </footer>
    </div>
  </div>
</template>
