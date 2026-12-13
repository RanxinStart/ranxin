<script setup lang="ts">
import { ChevronLeft, ChevronRight, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, onMounted, onUnmounted, ref } from "vue";
import ImageCopyButton from "@/components/ImageCopyButton.vue";

const props = withDefaults(
  defineProps<{
    urls: string[];
    initialIndex?: number;
  }>(),
  {
    initialIndex: 0,
  },
);

const visible = usePopupVisible();
const { close } = usePopupMethods();

// ===== 多图切换（循环：最后一张的下一张回到第一张） =====
const total = computed(() => props.urls.length);
const hasMultiple = computed(() => total.value > 1);
const currentIndex = ref(Math.min(Math.max(props.initialIndex, 0), Math.max(total.value - 1, 0)));
const currentUrl = computed(() => props.urls[currentIndex.value] || "");

/**
 * 是否为 SVG
 *
 * 矢量图没有真实的像素尺寸：无 width/height 时 `<img>` 固有尺寸回退到 300×150，
 * 带小尺寸声明时甚至只有 24×24。只用 max-* 约束会渲染成很小一块，
 * 因此 SVG 改为按视口等比铺满（object-contain 保持比例，缩放仍为矢量）。
 */
const isSvg = computed(() => /\.svg(?:[?#]|$)/i.test(currentUrl.value));

function resetView() {
  scale.value = 1;
  position.value = { x: 0, y: 0 };
}

function goPrev() {
  if (!total.value) return;
  currentIndex.value = (currentIndex.value - 1 + total.value) % total.value;
  resetView();
}

function goNext() {
  if (!total.value) return;
  currentIndex.value = (currentIndex.value + 1) % total.value;
  resetView();
}

const scale = ref(1);
const position = ref({ x: 0, y: 0 });
const dragging = ref(false);
const dragStart = ref({ x: 0, y: 0 });

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;
const SCALE_STEP = 0.25;

onMounted(() => {
  window.addEventListener("keydown", handleKeyDown);
});

onUnmounted(() => {
  window.removeEventListener("keydown", handleKeyDown);
});

function handleWheel(event: WheelEvent) {
  event.preventDefault();
  const delta = event.deltaY > 0 ? -SCALE_STEP : SCALE_STEP;
  scale.value = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale.value + delta));
}

// 在图片容器上按下指针：开始拖动，并捕获指针以确保后续事件持续送达本元素
function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) return;
  dragging.value = true;
  dragStart.value = {
    x: event.clientX - position.value.x,
    y: event.clientY - position.value.y,
  };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  event.preventDefault();
  event.stopPropagation();
}

function handlePointerMove(event: PointerEvent) {
  if (!dragging.value) return;
  position.value = {
    x: event.clientX - dragStart.value.x,
    y: event.clientY - dragStart.value.y,
  };
}

function handlePointerUp(event: PointerEvent) {
  if (event.button !== 0) return;
  dragging.value = false;
  try {
    (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
  } catch {}
  event.stopPropagation();
}

// 点击背景（非图片区域）才关闭
function handleBackdropClick(event: MouseEvent) {
  // 仅当点击的是背景层本身时才关闭，避免点到图片或按钮时误关
  if (event.target === event.currentTarget) {
    close(undefined);
  }
}

function closePreview() {
  close(undefined);
}

function handleDoubleClick() {
  resetView();
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.key === "Escape") close(undefined);
  else if (event.key === "0") handleDoubleClick();
  else if (event.key === "+" || event.key === "=")
    scale.value = Math.min(MAX_SCALE, scale.value + SCALE_STEP);
  else if (event.key === "-") scale.value = Math.max(MIN_SCALE, scale.value - SCALE_STEP);
  else if (event.key === "ArrowLeft") goPrev();
  else if (event.key === "ArrowRight") goNext();
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-[200] bg-ink/85 backdrop-blur-md flex items-center justify-center overflow-hidden"
    @wheel="handleWheel"
    @click="handleBackdropClick"
    @keydown.self.enter="closePreview"
    @keydown.self.space.prevent="closePreview"
  >
    <ImageCopyButton :src="currentUrl" class="absolute top-5 right-16 z-10" />
    <button
      type="button"
      @click.stop="close(undefined)"
      class="absolute top-5 right-5 p-2 bg-paper/15 hover:bg-paper/25 rounded-full text-white backdrop-blur-md transition-colors z-10"
    >
      <X class="w-5 h-5" />
    </button>

    <!-- 左右切换按钮：多张图片时显示，循环切换 -->
    <button
      v-if="hasMultiple"
      type="button"
      @click.stop="goPrev"
      class="absolute left-5 top-1/2 -translate-y-1/2 p-3 bg-paper/15 hover:bg-paper/25 rounded-full text-white backdrop-blur-md transition-colors z-10"
      title="上一张（←）"
    >
      <ChevronLeft class="w-6 h-6" />
    </button>
    <button
      v-if="hasMultiple"
      type="button"
      @click.stop="goNext"
      class="absolute right-5 top-1/2 -translate-y-1/2 p-3 bg-paper/15 hover:bg-paper/25 rounded-full text-white backdrop-blur-md transition-colors z-10"
      title="下一张（→）"
    >
      <ChevronRight class="w-6 h-6" />
    </button>

    <article
      class="select-none"
      :class="{ 'transition-transform': !dragging, 'duration-150 ease-out': !dragging }"
      :style="{
        transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
        cursor: dragging ? 'grabbing' : 'grab',
        touchAction: 'none',
      }"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerUp"
      @dblclick.stop="handleDoubleClick"
    >
      <img
        :key="currentUrl"
        :src="currentUrl"
        alt="预览图片"
        draggable="false"
        class="object-contain block"
        :class="isSvg ? 'w-[80vw] h-[80vh]' : 'max-w-[80vw] max-h-[80vh]'"
      >
    </article>

    <div
      class="absolute bottom-5 left-1/2 -translate-x-1/2 bg-ink/70 text-white px-4 py-2 rounded-[3px] text-sm pointer-events-none backdrop-blur-md flex items-center gap-2"
    >
      <span>{{ Math.round(scale * 100) }}%</span>
      <span v-if="hasMultiple" class="text-white/40">|</span>
      <span v-if="hasMultiple">{{ currentIndex + 1 }} / {{ total }}</span>
    </div>
    <div
      class="absolute top-5 left-1/2 -translate-x-1/2 bg-ink/55 text-white/70 px-3 py-1.5 rounded-[3px] text-xs pointer-events-none backdrop-blur-md"
    >
      <span>滚轮缩放 | 双击还原 | 拖动图片{{ hasMultiple ? " | ← → 切换" : "" }} | ESC 关闭</span>
    </div>
  </div>
</template>
