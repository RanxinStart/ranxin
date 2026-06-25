<script setup lang="ts">
/**
 * 型月选项菜单导航
 * - 垂直列表致敬 Galgame 选项界面
 * - hover 时金箔描边 + 左移 + 金箔底纹
 * - 键盘上下方向键导航（无障碍）
 */
import { ref, onMounted, onUnmounted } from 'vue'

interface MenuItem {
  label: string
  to: string
}

interface Props {
  items: MenuItem[]
  /** 菜单标题（可选，手写体显示） */
  title?: string
}

const props = withDefaults(defineProps<Props>(), {
  title: '',
})

const activeIndex = ref(0)

// 键盘导航：上下方向键切换选项
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value + 1) % props.items.length
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + props.items.length) % props.items.length
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

// 音效占位：hover 时调用
function playHoverSound() {
  // TODO: 接入音效资源
  console.log('[SFX] menu hover')
}
</script>

<template>
  <nav class="flex flex-col gap-1 max-w-md mx-auto py-8">
    <!-- 菜单标题：手写体金箔 -->
    <div v-if="title" class="font-hand text-2xl text-gold mb-4 text-center tracking-widest">
      {{ title }}
    </div>

    <a
      v-for="(item, i) in items"
      :key="item.to"
      :href="item.to"
      class="group flex items-center gap-3 px-6 py-4 border-l-2 transition-all duration-300 cursor-pointer"
      :class="activeIndex === i
        ? 'border-gold bg-gold/10 text-gold shadow-gold-glow'
        : 'border-moon/10 text-moon hover:border-gold hover:bg-gold/5'"
      @mouseenter="activeIndex = i; playHoverSound()"
    >
      <!-- 选项前缀指示符：金箔菱形 -->
      <span class="font-serif text-xs opacity-70">◇</span>
      <span class="font-serif text-lg tracking-wide transition-transform group-hover:translate-x-1">
        {{ item.label }}
      </span>
    </a>
  </nav>
</template>
