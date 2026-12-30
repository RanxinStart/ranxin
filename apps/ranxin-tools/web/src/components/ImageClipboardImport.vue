<script setup lang="ts">
import { ClipboardPaste } from "@lucide/vue";
import { onScopeDispose, ref } from "vue";
import { clipboardEventImages, readClipboardImages } from "@/utils/clipboardImages";

const props = defineProps<{ label?: string; disabled?: boolean }>();
const emit = defineEmits<{ files: [files: File[]] }>();
const feedback = ref("");
const reading = ref(false);
let alive = true;
onScopeDispose(() => {
  alive = false;
});

async function importImages() {
  if (props.disabled || reading.value) return;
  feedback.value = "";
  reading.value = true;
  try {
    const files = await readClipboardImages();
    if (!alive || props.disabled) return;
    if (files.length) emit("files", files);
    else feedback.value = "剪贴板里没有图片。";
  } catch {
    if (alive) feedback.value = "无法读取剪贴板；选中此按钮后可按 Ctrl+V。";
  } finally {
    reading.value = false;
  }
}

function paste(event: ClipboardEvent) {
  if (props.disabled || reading.value || event.defaultPrevented) return;
  const files = clipboardEventImages(event);
  if (!files.length) return;
  // 仅在该入口消费图片粘贴，避免同一张图又被全局暂存盘接收。
  event.preventDefault();
  event.stopPropagation();
  feedback.value = "";
  emit("files", files);
}
</script>

<template>
  <div class="flex min-w-0 flex-wrap items-center gap-1.5">
    <button
      type="button"
      title="点击从剪贴板导入，或聚焦后按 Ctrl+V"
      :disabled="disabled"
      :aria-busy="reading"
      class="inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-[3px] border border-gold-line px-2 text-xs font-medium text-ink-dim hover:bg-ink/[0.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:opacity-50"
      @click="importImages"
      @paste="paste"
    >
      <ClipboardPaste class="size-3.5" aria-hidden="true" />
      {{ reading ? "读取中…" : label || "粘贴图片" }}
    </button>
    <span v-if="feedback" role="status" class="min-w-0 text-[11px] text-ink-dim">
      {{ feedback }}
    </span>
  </div>
</template>
