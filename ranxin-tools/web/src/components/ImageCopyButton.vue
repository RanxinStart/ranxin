<script setup lang="ts">
import { Check, Copy, LoaderCircle } from "@lucide/vue";
import { useTimeoutFn } from "@vueuse/core";
import { computed, ref } from "vue";
import { useToast } from "@/composables/useToast";

const props = defineProps<{ src: string; compact?: boolean }>();
const toast = useToast();
const copying = ref(false);
const copiedUrl = ref("");
const copied = computed(() => copiedUrl.value === props.src && !!props.src);
const { start: resetCopied } = useTimeoutFn(
  () => {
    copiedUrl.value = "";
  },
  2000,
  { immediate: false },
);

async function loadPng(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("图片加载失败");
  const blob = await response.blob();
  if (blob.type === "image/png") return blob;

  // COS 图片通常为 WebP；按原始尺寸转 PNG，供系统剪贴板使用。
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法转换图片");
    ctx.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("无法转换图片"))),
        "image/png",
      );
    });
  } finally {
    bitmap.close();
  }
}

async function copyImage() {
  if (copying.value || !props.src) return;
  if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
    toast.error("当前浏览器不支持复制图片，请右键图片选择复制");
    return;
  }
  copying.value = true;
  const url = props.src;
  try {
    // 立即请求写入，图片异步准备，避免加载期间丢失用户手势授权。
    await navigator.clipboard.write([new ClipboardItem({ "image/png": loadPng(url) })]);
    copiedUrl.value = url;
    resetCopied();
    toast.success("图片已复制到剪贴板");
  } catch (error) {
    const denied = error instanceof DOMException && error.name === "NotAllowedError";
    toast.error(
      denied
        ? "剪贴板权限被拒绝，请允许访问或右键图片复制"
        : "复制图片失败，请检查图片加载后重试，或右键图片复制",
    );
  } finally {
    copying.value = false;
  }
}
</script>

<template>
  <button
    type="button"
    :disabled="copying || !src"
    :title="copying ? '正在复制图片' : copied ? '图片已复制' : '复制图片'"
    :aria-label="copying ? '正在复制图片' : copied ? '图片已复制' : '复制图片'"
    class="inline-flex items-center justify-center gap-1.5 rounded-[3px] border border-gold-line bg-white/90 text-ink backdrop-blur-sm hover:bg-white transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-ink/40"
    :class="compact ? 'p-1.5' : 'px-3 py-2 text-xs font-medium'"
    @pointerdown.stop
    @mousedown.stop
    @dragstart.stop.prevent
    @dblclick.stop
    @click.stop="copyImage"
  >
    <LoaderCircle v-if="copying" class="w-4 h-4 animate-spin" />
    <Check v-else-if="copied" class="w-4 h-4 text-emerald-700" />
    <Copy v-else class="w-4 h-4" />
    <span v-if="!compact">{{ copying ? "复制中…" : copied ? "已复制" : "复制图片" }}</span>
  </button>
</template>
