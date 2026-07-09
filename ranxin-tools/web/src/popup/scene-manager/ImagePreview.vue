<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { X } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'

const props = defineProps<{
  url: string
}>()

const visible = usePopupVisible()
const { close } = usePopupMethods()

const scale = ref(1)
const position = ref({ x: 0, y: 0 })
const dragging = ref(false)
const dragStart = ref({ x: 0, y: 0 })
const imageWrapRef = ref<HTMLElement | null>(null)

const MIN_SCALE = 0.25
const MAX_SCALE = 5
const SCALE_STEP = 0.25

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
})

function handleWheel(event: WheelEvent) {
  event.preventDefault()
  const delta = event.deltaY > 0 ? -SCALE_STEP : SCALE_STEP
  scale.value = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale.value + delta))
}

// 在图片容器上按下指针：开始拖动，并捕获指针以确保后续事件持续送达本元素
function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  dragging.value = true
  dragStart.value = {
    x: event.clientX - position.value.x,
    y: event.clientY - position.value.y
  }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  event.preventDefault()
  event.stopPropagation()
}

function handlePointerMove(event: PointerEvent) {
  if (!dragging.value) return
  position.value = {
    x: event.clientX - dragStart.value.x,
    y: event.clientY - dragStart.value.y
  }
}

function handlePointerUp(event: PointerEvent) {
  if (event.button !== 0) return
  dragging.value = false
  try {
    ;(event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId)
  } catch {}
  event.stopPropagation()
}

// 点击背景（非图片区域）才关闭
function handleBackdropClick(event: MouseEvent) {
  // 仅当点击的是背景层本身时才关闭，避免点到图片或按钮时误关
  if (event.target === event.currentTarget) {
    close()
  }
}

function handleDoubleClick() {
  scale.value = 1
  position.value = { x: 0, y: 0 }
}

function handleKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
  else if (event.key === '0') handleDoubleClick()
  else if (event.key === '+' || event.key === '=') scale.value = Math.min(MAX_SCALE, scale.value + SCALE_STEP)
  else if (event.key === '-') scale.value = Math.max(MIN_SCALE, scale.value - SCALE_STEP)
}
</script>

<template>
  <div
    v-if="visible"
    class="fixed inset-0 z-[200] bg-black/85 backdrop-blur-sm flex items-center justify-center overflow-hidden"
    @wheel="handleWheel"
    @click="handleBackdropClick"
  >
    <button
      @click.stop="close"
      class="absolute top-5 right-5 p-2 bg-white/10 hover:bg-white/20 rounded-full text-white backdrop-blur-md transition-colors z-10"
    >
      <X class="w-5 h-5" />
    </button>
    <div
      ref="imageWrapRef"
      class="select-none"
      :class="{ 'transition-transform': !dragging, 'duration-150 ease-out': !dragging }"
      :style="{
        transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
        cursor: dragging ? 'grabbing' : 'grab',
        touchAction: 'none'
      }"
      @pointerdown="handlePointerDown"
      @pointermove="handlePointerMove"
      @pointerup="handlePointerUp"
      @dblclick.stop="handleDoubleClick"
    >
      <img :src="props.url" alt="预览图片" class="max-w-[80vw] max-h-[80vh] object-contain block pointer-events-none" />
    </div>
    <div class="absolute bottom-5 left-1/2 -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded-lg text-sm pointer-events-none backdrop-blur-sm">
      <span>{{ Math.round(scale * 100) }}%</span>
    </div>
    <div class="absolute top-5 left-1/2 -translate-x-1/2 bg-black/60 text-gray-300 px-3 py-1.5 rounded-lg text-xs pointer-events-none backdrop-blur-sm">
      <span>滚轮缩放 | 双击还原 | 拖动图片 | ESC 关闭</span>
    </div>
  </div>
</template>
