<script setup lang="ts">
import { X } from "@lucide/vue";
import { ref } from "vue";
import type { ArtifactView } from "@/types/workbench";

const dialog = ref<HTMLDialogElement | null>(null);
const src = ref("");
const alt = ref("");
const caption = ref("");
const path = ref("");

function open(artifact: ArtifactView): void {
  if (!artifact.previewUrl) return;
  src.value = artifact.previewUrl;
  alt.value = artifact.title;
  caption.value = artifact.title;
  path.value = artifact.path;
  dialog.value?.showModal();
}

function close(): void {
  dialog.value?.close();
}

function onBackdrop(event: MouseEvent): void {
  if (event.target === dialog.value) close();
}

defineExpose({ open });
</script>

<template>
  <dialog
    ref="dialog"
    class="m-auto max-h-[92vh] max-w-[94vw] border border-line bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/75"
    @click="onBackdrop"
    @keydown.esc="close"
  >
    <div class="flex items-center justify-between gap-4 border-b border-line px-4 py-2">
      <div class="min-w-0">
        <p class="truncate font-serif text-sm">{{ caption }}</p>
        <p class="truncate font-mono text-[10px] text-ink-soft">{{ path }}</p>
      </div>
      <button
        type="button"
        class="btn-quiet shrink-0 border-0"
        aria-label="关闭预览"
        @click="close"
      >
        <X :size="16" />
      </button>
    </div>
    <div class="flex items-center justify-center bg-paper-deep/50 p-3">
      <img :src="src" :alt="alt" class="max-h-[78vh] max-w-[86vw] object-contain">
    </div>
  </dialog>
</template>
