<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { onClickOutside, useEventListener } from "@vueuse/core";
import { nextTick, ref, watch } from "vue";
import { useToast } from "@/composables/useToast";
import { encodeCanvasPng } from "@/tools/GilbertObfuscator/composables/useGilbertFiles";

const props = defineProps<{
  stage: HTMLElement | null;
  canvas: HTMLCanvasElement | null;
  image: ImageData;
  disabled?: boolean;
}>();
const toast = useToast();
const menu = ref<HTMLElement | null>(null);
const action = ref<HTMLButtonElement | null>(null);
const position = ref<{ x: number; y: number } | null>(null);
const copying = ref(false);

function close(restoreFocus = false) {
  if (!position.value) return;
  position.value = null;
  if (restoreFocus) props.stage?.focus({ preventScroll: true });
}

function open(clientX?: number, clientY?: number) {
  const rect = props.stage?.getBoundingClientRect();
  if (!rect) return;
  const x = clientX === undefined ? 10 : clientX - rect.left;
  const y = clientY === undefined ? 10 : clientY - rect.top;
  position.value = {
    x: Math.max(0, Math.min(x, rect.width - 134)),
    y: Math.max(0, Math.min(y, rect.height - 44)),
  };
  void nextTick(() => action.value?.focus({ preventScroll: true }));
}

useEventListener(
  () => props.stage,
  "contextmenu",
  (event) => {
    if (!props.canvas || props.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    open(event.clientX, event.clientY);
  },
);
useEventListener(
  () => props.stage,
  "keydown",
  (event) => {
    if (
      !props.canvas ||
      props.disabled ||
      !(event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    open();
  },
);
onClickOutside(menu, () => close());
watch([() => props.image, () => props.disabled], () => close());

async function copy() {
  const canvas = props.canvas;
  close(true);
  if (!canvas?.width || !canvas.height || props.disabled || copying.value) return;
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    toast.error("此环境不支持复制图片，可以下载 PNG");
    return;
  }
  copying.value = true;
  try {
    // 保持同一次点击的授权，原尺寸 PNG 在后台编码。
    await navigator.clipboard.write([new ClipboardItem({ "image/png": encodeCanvasPng(canvas) })]);
    toast.success("图片已复制到剪贴板");
  } catch (error) {
    toast.error(
      error instanceof DOMException && error.name === "NotAllowedError"
        ? "剪贴板权限被拒绝，可以下载 PNG"
        : "复制图片失败，请重试或下载 PNG",
    );
  } finally {
    copying.value = false;
  }
}
</script>

<template>
  <div
    v-if="position"
    ref="menu"
    role="menu"
    aria-label="图片操作"
    class="absolute z-10 w-32 rounded-lg border border-(--g-line) bg-(--g-surface) p-1 shadow-xl"
    :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    @pointerdown.stop
    @contextmenu.stop.prevent
    @keydown.esc.stop.prevent="close(true)"
    @keydown.up.stop.prevent
    @keydown.down.stop.prevent
    @keydown.left.stop.prevent
    @keydown.right.stop.prevent
    @keydown.tab="close()"
  >
    <button
      ref="action"
      type="button"
      role="menuitem"
      :disabled="copying"
      class="g-btn g-quiet w-full !min-h-8 !justify-start !px-2"
      @click="copy"
      @keydown.enter.stop
    >
      <Copy />复制图片
    </button>
  </div>
</template>
