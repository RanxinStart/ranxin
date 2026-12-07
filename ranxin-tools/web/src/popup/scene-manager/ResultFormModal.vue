<script setup lang="ts">
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import ResultFormPanel from "./ResultFormPanel.vue";
import type { PromptItem, ResultFormModalResult } from "./types";

/** 弹窗外壳：local=true 时遮罩只覆盖宿主窗口，false 时全屏（legacy 路由默认） */
const props = defineProps<{
  initialPrompt?: string;
  scenes?: PromptItem[];
  initialSceneId?: string | null;
  local?: boolean;
}>();
const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    :class="
      props.local
        ? 'pointer-events-auto absolute inset-0 z-20 flex items-center justify-center overflow-auto bg-ink/30 p-4 backdrop-blur-sm'
        : 'fixed inset-0 z-[9999] flex items-center justify-center bg-ink/30 p-4 backdrop-blur-md animate-fade-in sm:p-6'
    "
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="dialog-box flex w-full max-w-4xl flex-col overflow-hidden"
      :class="props.local ? 'max-h-full' : 'max-h-[88vh] animate-slide-up'"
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
