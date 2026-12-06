<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import PromptResultDialog from "@/popup/prompt-composer/PromptResultDialog.vue";
import { usePromptActions } from "../composables/usePromptActions";

const props = defineProps<{ prompt: string }>();

const { copyText, createResult, needsScene, goSceneManager } = usePromptActions(() => props.prompt);

async function viewResult(): Promise<void> {
  await useFunctionComponent({
    component: PromptResultDialog,
    props: { text: props.prompt, readonly: true },
  });
}
</script>

<template>
  <div class="flex h-full flex-col gap-3">
    <div class="rounded-button border border-gold-line/50 bg-paper p-3">
      <p class="text-xs text-ink-dim">结果由所选值按分类顺序拼接，不添加额外文案。</p>
      <p class="mt-1 font-mono text-[11px] text-ink-mute">{{ prompt.length }} 字</p>
    </div>

    <button
      type="button"
      class="rounded-button border border-gold-line/70 px-3 py-2 text-left text-xs text-ink hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
      :disabled="!prompt.trim()"
      @click="viewResult"
    >
      查看完整结果 →
    </button>

    <div class="mt-auto space-y-2 border-t border-gold-line/40 pt-3">
      <button
        type="button"
        class="w-full rounded-button border border-gold-line/70 px-3 py-2 text-xs text-ink hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="!prompt.trim()"
        @click="copyText"
      >
        复制
      </button>
      <button
        type="button"
        class="w-full rounded-button border border-gold bg-gold/10 px-3 py-2 text-xs text-gold hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="!prompt.trim()"
        @click="createResult"
      >
        创建结果
      </button>
      <button
        v-if="needsScene"
        type="button"
        class="w-full rounded-button border border-sakura/40 px-3 py-2 text-xs text-sakura-deep hover:bg-sakura/10"
        @click="goSceneManager"
      >
        去场景管理器
      </button>
    </div>
  </div>
</template>
