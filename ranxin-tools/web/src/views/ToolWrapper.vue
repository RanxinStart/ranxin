<script setup lang="ts">
import { defineProps, computed, defineAsyncComponent } from 'vue'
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
  <div class="relative w-full max-w-5xl mx-auto flex flex-col items-center mt-10">
    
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

    <!-- 工具主体框：伪装成对话框形式 -->
    <div
      v-else
      class="dialog-box w-full animate-slide-up relative mt-8"
    >
      <!-- 人名框：当做工具标题使用 -->
      <div
        class="absolute -top-6 left-6 bg-gradient-to-r from-sakura-light to-sakura-deep text-white px-8 py-2 rounded-t-lg rounded-br-2xl shadow-sakura-glow font-bold text-lg tracking-widest z-20 border-2 border-white/50 backdrop-blur-sm"
      >
        {{ tool.name }}
      </div>

      <!-- 内容区 -->
      <div class="p-8 pt-10 min-h-[60vh] relative z-10 text-text-white">
        <p class="font-sans text-sm text-sakura-light mb-6 pb-4 border-b border-white/20">
          {{ tool.description }}
        </p>

        <Suspense>
          <template #default>
            <component :is="ToolComponent" />
          </template>
          <template #fallback>
            <!-- 加载态 -->
            <div class="flex flex-col items-center justify-center h-64 text-white">
              <div
                class="animate-spin rounded-full h-10 w-10 mb-4"
                style="border: 3px solid rgba(255,183,197,0.3); border-top-color: var(--color-sakura-deep);"
              />
              <span class="font-serif tracking-widest text-sakura-light animate-pulse">
                加载中...
              </span>
            </div>
          </template>
        </Suspense>
      </div>
    </div>
  </div>
</template>
