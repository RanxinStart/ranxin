<script lang="tsx" setup>
import dayjs from "dayjs";
import { usePopupAll } from "@stardev/fn-component-gen";

type TProps = {
  imageSrc: string;
};
const props = defineProps<TProps>();

const { visible, close } = usePopupAll();

// ==================== 常量配置 ====================
const MIN_SCALE = 0.25; // 最小缩放比例（25%）
const MAX_SCALE = 5; // 最大缩放比例（500%）
const SCALE_STEP = 0.25; // 每次滚动的缩放步长（10%）
const DRAG_THRESHOLD = 5; // 判定为拖动的最小移动距离（像素）

// 滚动缩放行为配置：
// - 'center': 每次滚动都重新定位到屏幕中央（简单直接）
// - 'mouse': 以鼠标位置为中心缩放（更符合专业软件习惯，推荐）
const SCROLL_BEHAVIOR = "mouse" as "center" | "mouse";
// =================================================

const scale = ref(1);
const position = ref({ x: 0, y: 0 });
const isDragging = ref(false);
const dragStart = ref({ x: 0, y: 0 });
const mouseDownPos = ref({ x: 0, y: 0 });
const mouseDownTime = ref(0);
const isDragOperation = ref(false);
const imageRef = ref<HTMLElement | null>(null);

const handleWheel = (event: WheelEvent) => {
  event.preventDefault();

  const delta = event.deltaY > 0 ? -SCALE_STEP : SCALE_STEP;
  const newScale = Math.max(
    MIN_SCALE,
    Math.min(MAX_SCALE, scale.value + delta)
  );

  // 如果缩放没有变化，直接返回
  if (newScale === scale.value) return;

  if (SCROLL_BEHAVIOR === "center") {
    // 方式1：每次滚动都重置到屏幕中央
    position.value = { x: 0, y: 0 };
  } else {
    // 方式2：以鼠标位置为中心进行缩放（推荐）
    const container = event.currentTarget as HTMLElement;
    const containerRect = container.getBoundingClientRect();

    // 计算图片当前的中心位置
    const currentImageCenterX = containerRect.width / 2 + position.value.x;
    const currentImageCenterY = containerRect.height / 2 + position.value.y;

    // 计算鼠标相对于容器的位置
    const mouseX = event.clientX - containerRect.left;
    const mouseY = event.clientY - containerRect.top;

    // 计算鼠标相对于图片中心的偏移
    const offsetX = mouseX - currentImageCenterX;
    const offsetY = mouseY - currentImageCenterY;

    // 缩放后，调整位置以保持鼠标指向的点在相同位置
    const scaleRatio = newScale / scale.value;
    position.value = {
      x: position.value.x - offsetX * (scaleRatio - 1),
      y: position.value.y - offsetY * (scaleRatio - 1),
    };
  }

  scale.value = newScale;
};

const handleMouseDown = (event: MouseEvent) => {
  if (event.button !== 0) return;

  isDragging.value = true;
  isDragOperation.value = false;
  dragStart.value = {
    x: event.clientX - position.value.x,
    y: event.clientY - position.value.y,
  };
  mouseDownPos.value = {
    x: event.clientX,
    y: event.clientY,
  };
  mouseDownTime.value = dayjs().valueOf();
  event.preventDefault();
};

const handleMouseMove = (event: MouseEvent) => {
  if (!isDragging.value) return;

  const moveDistance = Math.sqrt(
    Math.pow(event.clientX - mouseDownPos.value.x, 2) +
      Math.pow(event.clientY - mouseDownPos.value.y, 2)
  );

  if (moveDistance > DRAG_THRESHOLD) {
    isDragOperation.value = true;
  }

  if (isDragOperation.value) {
    position.value = {
      x: event.clientX - dragStart.value.x,
      y: event.clientY - dragStart.value.y,
    };
  }
};

const handleMouseUp = (event: MouseEvent) => {
  if (event.button !== 0) return;

  isDragging.value = false;

  if (isDragOperation.value) {
    event.stopPropagation();
  }
};

const handleClick = (event: MouseEvent) => {
  if (isDragOperation.value) {
    event.stopPropagation();
    return;
  }
  close(null);
};

const handleDoubleClick = () => {
  scale.value = 1;
  position.value = { x: 0, y: 0 };
};

const handleKeyDown = (event: KeyboardEvent) => {
  if (event.key === "Escape") {
    close(null);
  } else if (event.key === "0") {
    handleDoubleClick();
  } else if (event.key === "+" || event.key === "=") {
    scale.value = Math.min(MAX_SCALE, scale.value + SCALE_STEP);
  } else if (event.key === "-") {
    scale.value = Math.max(MIN_SCALE, scale.value - SCALE_STEP);
  }
};

onMounted(() => {
  window.addEventListener("mousemove", handleMouseMove);
  window.addEventListener("mouseup", handleMouseUp);
  window.addEventListener("keydown", handleKeyDown);
});

onUnmounted(() => {
  window.removeEventListener("mousemove", handleMouseMove);
  window.removeEventListener("mouseup", handleMouseUp);
  window.removeEventListener("keydown", handleKeyDown);
});
</script>

<template>
  <n-modal @contextmenu="(e:any) => e.preventDefault()" v-model:show="visible">
    <div
      class="w-screen h-screen bg-black/80 flex items-center justify-center overflow-hidden relative cursor-grab active:cursor-grabbing"
      @wheel="handleWheel"
      @mousedown="handleMouseDown"
      @click="handleClick"
    >
      <div
        ref="imageRef"
        class="image-wrapper select-none"
        :class="{ dragging: isDragging && isDragOperation }"
        :style="{
          transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
          cursor: isDragging && isDragOperation ? 'grabbing' : 'grab',
        }"
        @dblclick="handleDoubleClick"
      >
        <img :src="props.imageSrc" alt="预览图片" class="max-w-[80vw] max-h-[80vh] object-contain block pointer-events-none" />
      </div>
      <div class="absolute bottom-5 left-1/2 -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded text-sm pointer-events-none backdrop-blur-sm">
        <span>{{ Math.round(scale * 100) }}%</span>
      </div>
      <div class="absolute top-5 left-1/2 -translate-x-1/2 bg-black/60 text-[#ccc] px-3 py-1.5 rounded text-xs pointer-events-none backdrop-blur-sm">
        <span> 滚轮缩放 | ESC关闭 </span>
      </div>
    </div>
  </n-modal>
</template>

<style lang="scss" scoped>
.image-wrapper {
  transition: transform 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  -webkit-user-drag: none;
  will-change: transform;

  &.dragging {
    transition: none;
    cursor: grabbing !important;
  }
}
</style>
