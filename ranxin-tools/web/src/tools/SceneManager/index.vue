<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { apiClient } from '@/composables/useApi'
import { Plus, Settings, Play, Image as ImageIcon } from 'lucide-vue-next'

const scenes = ref<any[]>([])
const loading = ref(true)

onMounted(async () => {
  try {
    scenes.value = await apiClient.get('/scenes')
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-8">
      <h3 class="text-lg font-semibold text-gray-800 dark:text-gray-200">场景列表</h3>
      <button class="flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-xl hover:bg-primary-700 transition-colors text-sm font-medium shadow-sm shadow-primary-500/20">
        <Plus class="w-4 h-4" />
        新建场景
      </button>
    </div>

    <div v-if="loading" class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div v-for="i in 3" :key="i" class="animate-pulse bg-gray-100 dark:bg-gray-800 rounded-2xl h-32" />
    </div>

    <div v-else-if="scenes.length === 0" class="text-center py-16 border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-3xl">
      <Settings class="w-12 h-12 text-gray-300 dark:text-gray-700 mx-auto mb-4" />
      <p class="text-gray-500 mb-4">暂无场景，开始创建你的第一个场景参数配置</p>
      <button class="px-5 py-2.5 bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-400 rounded-full font-medium hover:bg-primary-100 dark:hover:bg-primary-900/50 transition-colors">
        立即创建
      </button>
    </div>

    <div v-else class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      <div v-for="scene in scenes" :key="scene.id" class="group bg-white dark:bg-gray-950 border border-gray-100 dark:border-gray-800 rounded-2xl p-5 hover:border-primary-200 dark:hover:border-primary-900/50 transition-colors hover:shadow-xl hover:shadow-primary-500/5">
        <h4 class="font-bold mb-2">{{ scene.name }}</h4>
        <p class="text-sm text-gray-500 line-clamp-2 mb-4">{{ scene.description || '无描述' }}</p>
        <div class="flex items-center justify-between mt-auto">
          <div class="text-xs text-gray-400">{{ new Date(scene.updated_at).toLocaleDateString() }}</div>
          <div class="flex gap-2">
            <button class="p-1.5 text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 rounded-lg transition-colors" title="管理图片">
              <ImageIcon class="w-4 h-4" />
            </button>
            <button class="p-1.5 text-gray-400 hover:text-green-600 hover:bg-green-50 dark:hover:bg-green-900/30 rounded-lg transition-colors" title="推演记录">
              <Play class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
