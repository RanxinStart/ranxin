<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import ResultFormPanel from "./ResultFormPanel.vue";
import type { PromptItem, ResultFormModalResult } from "./types";

/** 弹窗外壳（供 legacy 路由使用）；桌面 app 内直接使用 ResultFormPanel 内嵌在窗口里 */
const props = defineProps<{
  initialPrompt?: string;
  scenes?: PromptItem[];
  initialSceneId?: string | null;
}>();
const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-[9999] bg-ink/30 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="dialog-box w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden animate-slide-up"
    >
      <ResultFormPanel
        :initial-prompt="props.initialPrompt"
        :scenes="props.scenes"
        :initial-scene-id="props.initialSceneId"
        @submit="confirm($event as ResultFormModalResult)"
        @cancel="close(undefined)"
      />
    </div>
  </div>
</template>
