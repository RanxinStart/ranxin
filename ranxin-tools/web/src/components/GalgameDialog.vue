<script setup lang="ts">
/**
 * Project Sakura 对话框组件
 * - 打字机逐字显示
 * - 点击跳过到全文
 * - 樱粉色姓名框 + 毛玻璃文本框
 * - 立绘支持
 */
import { ref, computed, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'

interface Props {
  /** 完整台词文本 */
  text: string
  /** 说话者名称 */
  speaker?: string
  /** 逐字速度（毫秒/字） */
  speed?: number
  /** 是否禁用打字机，直接显示全文 */
  instant?: boolean
  /** 是否显示女主动态立绘 */
  showHeroine?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  speaker: '',
  speed: 45,
  instant: false,
  showHeroine: true,
})

const displayed = ref('')
const isTyping = computed(() => displayed.value.length < props.text.length)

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

function skip() {
  if (isTyping.value) {
    displayed.value = props.text
    pause()
  }
}
</script>

<template>
  <div class="relative w-full max-w-4xl mx-auto flex flex-col items-center">
    
    <!-- 立绘 (Character Sprite) - mix-blend-mode 用于去掉白色背景 -->
    <div
      v-if="showHeroine"
      class="w-64 transition-transform duration-700 hover:scale-105 cursor-pointer z-0 mb-[-2rem] animate-breathe"
      style="mix-blend-mode: multiply;"
    >
      <img src="/character-heroine.png" alt="Heroine" class="w-full h-auto drop-shadow-xl pointer-events-none" />
    </div>

    <!-- 对话框容器 -->
    <div
      class="w-full relative cursor-pointer z-10 animate-slide-up"
      @click="skip"
    >
      <!-- 人名框 -->
      <div
        v-if="speaker"
        class="absolute -top-7 left-6 bg-gradient-to-r from-sakura-light to-sakura-deep text-white px-8 py-1.5 rounded-t-lg rounded-br-2xl shadow-sakura-glow font-bold text-lg tracking-widest z-20 border-2 border-white/50 backdrop-blur-sm"
      >
        {{ speaker }}
      </div>

      <!-- 文本主框 (毛玻璃效果) -->
      <div class="dialog-box p-8 pt-10 relative group min-h-[140px]">
        <!-- 文本内容 -->
        <p class="text-xl md:text-2xl font-serif leading-relaxed tracking-wider">
          {{ displayed }}
          <span
            v-if="isTyping"
            class="inline-block w-1 h-6 ml-1 bg-sakura-deep animate-pulse align-middle"
          />
        </p>
        
        <!-- 继续播放的小箭头 -->
        <div
          v-if="!isTyping"
          class="absolute bottom-4 right-6 text-sakura-light text-2xl animate-bounce-slow"
        >
          ▼
        </div>
      </div>
    </div>
  </div>
</template>
