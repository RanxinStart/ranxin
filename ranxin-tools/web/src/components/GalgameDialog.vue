<script setup lang="ts">
/**
 * 型月对话框组件
 * - 打字机逐字显示（VueUse useIntervalFn）
 * - 点击跳过到全文
 * - 金箔说话者标签 + 月白台词
 * - 锐利边角 + 左上/右下金角装饰（.moon-dialog）
 */
import { ref, computed, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'

interface Props {
  /** 完整台词文本 */
  text: string
  /** 说话者名称（可选，显示在左上金箔标签） */
  speaker?: string
  /** 逐字速度（毫秒/字） */
  speed?: number
  /** 是否禁用打字机，直接显示全文 */
  instant?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  speaker: '',
  speed: 45,
  instant: false,
})

const displayed = ref('')                              // 当前已显示文本
const isTyping = computed(() => displayed.value.length < props.text.length)

// 打字机定时器：仅在有未显示字符时推进
const { pause, resume } = useIntervalFn(
  () => {
    if (displayed.value.length < props.text.length) {
      displayed.value = props.text.slice(0, displayed.value.length + 1)
    } else {
      pause()
    }
  },
  props.speed,
  { immediateCallback: true },
)

// 文本变化时重置打字机
watch(
  () => props.text,
  () => {
    if (props.instant) {
      displayed.value = props.text
    } else {
      displayed.value = ''
      resume()
    }
  },
  { immediate: true },
)

// 点击跳过：直接显示全文
function skip() {
  if (isTyping.value) {
    displayed.value = props.text
    pause()
  }
}
</script>

<template>
  <div
    class="moon-dialog relative w-full max-w-3xl mx-auto p-7 cursor-pointer animate-slide-up"
    @click="skip"
  >
    <!-- 说话者标签：金箔底 + 墨黑字，锐利无圆角 -->
    <div
      v-if="speaker"
      class="absolute -top-3 left-6 px-4 py-1 bg-gold text-ink-deep text-sm font-serif font-bold tracking-wider shadow-gold-glow"
    >
      {{ speaker }}
    </div>

    <!-- 台词内容：衬线 + 行高舒适 + 月白 -->
    <p class="font-serif text-lg leading-loose text-moon min-h-[1.5em] tracking-wide">
      {{ displayed }}
      <!-- 打字中显示闪烁金箔光标 -->
      <span
        v-if="isTyping"
        class="inline-block w-[3px] h-5 ml-1 bg-gold animate-flicker align-middle"
      />
    </p>

    <!-- 底部金线装饰 -->
    <div class="gold-divider mt-4" />
  </div>
</template>
