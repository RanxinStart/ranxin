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
  <div class="bg-white dark:bg-gray-900 rounded-3xl shadow-sm border border-gray-100 dark:border-gray-800 min-h-[70vh] overflow-hidden">
    <div v-if="!tool" class="flex flex-col items-center justify-center h-[50vh] text-center">
      <div class="text-6xl mb-4">🔍</div>
      <h2 class="text-2xl font-bold mb-2">未找到该工具</h2>
      <p class="text-gray-500 mb-6">可能已下线或 URL 有误</p>
      <router-link to="/" class="px-6 py-2.5 rounded-full bg-primary-600 text-white font-medium hover:bg-primary-700 transition-colors">
        返回大厅
      </router-link>
    </div>
    
    <div v-else class="h-full">
      <div class="border-b border-gray-100 dark:border-gray-800 px-8 py-5 bg-gray-50/50 dark:bg-gray-900/50">
        <h2 class="text-xl font-bold">{{ tool.name }}</h2>
        <p class="text-sm text-gray-500 mt-1">{{ tool.description }}</p>
      </div>
      
      <div class="p-8">
        <Suspense>
          <template #default>
            <component :is="ToolComponent" />
          </template>
          <template #fallback>
            <div class="flex items-center justify-center h-64 text-gray-400">
              <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mr-3"></div>
              加载中...
            </div>
          </template>
        </Suspense>
      </div>
    </div>
  </div>
</template>
