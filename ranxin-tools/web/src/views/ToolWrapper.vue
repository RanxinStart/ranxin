<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { toolsRegistry } from '@/registry/tools'

const props = defineProps<{
  id: string
}>()

const tool = computed(() => toolsRegistry[props.id])
const ToolComponent = computed(() => {
  if (!tool.value) return null
  return defineAsyncComponent(tool.value.component as any)
})
</script>

<template>
  <div class="relative w-full max-w-[120vh] mx-auto flex flex-col items-center mt-10">
    
    <!-- 未找到工具 -->
    <div v-if="!tool" class="w-full text-center mt-20 p-8 dialog-box">
      <h2 class="text-2xl font-serif text-white mb-4">似乎找不到你想要的工具呢...</h2>
      <p class="text-sakura-light mb-8">工具可能已被移除或路径错误。</p>
      <router-link
        to="/"
        class="inline-block px-8 py-3 bg-sakura hover:bg-sakura-deep text-white font-bold rounded-full shadow-sakura-glow transition-all duration-300 transform hover:-translate-y-1"
      >
        返回大厅
      </router-link>
    </div>

    <!-- 工具主体框：更通透、更轻盈的 iOS 玻璃态 -->
    <div
      v-else
      class="w-full animate-slide-up relative mt-8 bg-white/25 dark:bg-black/25 backdrop-blur-2xl rounded-3xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] border border-white/40 dark:border-white/10 overflow-hidden"
    >
      <!-- 顶部标题栏（纯文本态，融入背景） -->
      <div class="px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 class="text-xl font-bold text-gray-900 dark:text-white tracking-tight">{{ tool.name }}</h2>
          <p class="text-gray-600 dark:text-gray-300 text-xs mt-1 font-medium">{{ tool.description }}</p>
        </div>
        <div id="tool-header-actions" class="shrink-0" />
      </div>

      <!-- 内容区（去除固定最小高度，减小默认内边距带来的臃肿感） -->
      <div class="px-6 pb-8 relative z-10">
        <Suspense>
          <template #default>
            <component :is="ToolComponent" />
          </template>
          <template #fallback>
            <!-- 加载态 -->
            <div class="flex flex-col items-center justify-center h-48">
              <div
                class="animate-spin rounded-full h-8 w-8 mb-3 border-3 border-gray-200 dark:border-gray-700 border-t-blue-500 dark:border-t-blue-400"
              />
              <span class="text-sm font-medium text-gray-500 dark:text-gray-400 animate-pulse">
                加载中...
              </span>
            </div>
          </template>
        </Suspense>
      </div>
    </div>
  </div>
</template>
