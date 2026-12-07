<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import ResultFormPanel from "./ResultFormPanel.vue";
import type { PromptItem, ResultFormModalResult } from "./types";

/** 窗口内弹窗壳：遮罩只覆盖宿主窗口（absolute），不遮挡其它窗口 */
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
    class="absolute inset-0 z-20 flex items-center justify-center overflow-auto bg-ink/30 p-4 backdrop-blur-sm"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div class="dialog-box w-full max-w-4xl max-h-full">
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
