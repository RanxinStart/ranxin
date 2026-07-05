<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { apiClient } from '@/composables/useApi'
import { Plus, Settings, Trash2, Edit, Sparkles } from 'lucide-vue-next'

import { useFunctionComponent } from '@stardev/fn-component-gen'

const items = ref<any[]>([])
const loading = ref(true)

onMounted(async () => {
  await fetchItems()
})

async function fetchItems() {
  loading.value = true
  try {
    items.value = await apiClient.get('/prompt-items')
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

function ratingLabel(rating: number | null | undefined): string {
  if (rating === 3) return '好'
  if (rating === 2) return '中'
  if (rating === 1) return '差'
  return '未评价'
}

function ratingClass(rating: number | null | undefined): string {
  if (rating === 3) return 'text-green-600 dark:text-green-400 bg-green-500/10'
  if (rating === 2) return 'text-yellow-600 dark:text-yellow-400 bg-yellow-500/10'
  if (rating === 1) return 'text-red-600 dark:text-red-400 bg-red-500/10'
  return 'text-gray-500 dark:text-gray-400 bg-gray-500/10'
}

async function openCreateDialog() {
  const result = await useFunctionComponent({
    component: (await import('./components/SceneDialog.vue')).default,
  })
  if (result) {
    try {
      await apiClient.post('/prompt-items', result)
      await fetchItems()
    } catch (e) {
      console.error('Failed to create prompt item', e)
    }
  }
}

async function openEditDialog(item: any) {
  const result = await useFunctionComponent({
    component: (await import('./components/SceneDialog.vue')).default,
    props: { item }
  })
  if (result) {
    try {
      await apiClient.put(`/prompt-items/${item.id}`, result)
      await fetchItems()
    } catch (e) {
      console.error('Failed to update prompt item', e)
    }
  }
}

async function handleForkItem(item: any) {
  const result = await useFunctionComponent({
    component: (await import('./components/SceneDialog.vue')).default,
    props: { forkFrom: item }
  })
  if (result) {
    try {
      await apiClient.post('/prompt-items', result)
      await fetchItems()
    } catch (e) {
      console.error('Failed to fork prompt item', e)
    }
  }
}

async function handleDeleteItem(id: string) {
  if (!confirm('确定要删除这个 Prompt Item 吗？这会同时删除所有子结果和关联图片')) return
  try {
    await apiClient.delete(`/prompt-items/${id}`)
    await fetchItems()
  } catch (e) {
    console.error('Delete failed', e)
  }
}

async function openItemDetail(item: any) {
  const result = await useFunctionComponent({
    component: (await import('./components/PromptItemDetail.vue')).default,
    props: { item }
  })
  if (result?.refresh) {
    await fetchItems()
    if (result.openItem) {
      const found = items.value.find(i => i.id === result.openItem.id)
      if (found) {
        openItemDetail(found)
      }
    }
    if (result.forkFrom) {
      await handleForkItem(result.forkFrom)
    }
  }
}
</script>

<template>
  <div class="space-y-6 mt-2">
    <!-- 右上角操作区 -->
    <div class="flex items-center justify-end">
      <button
        @click="openCreateDialog"
        class="flex items-center gap-2 px-4 py-2 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-xl hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm focus:outline-none"
      >
        <Plus class="w-4 h-4" />
        新建 Prompt Item
      </button>
    </div>

    <!-- 加载骨架屏 -->
    <div v-if="loading" class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="i in 3"
        :key="i"
        class="animate-pulse bg-white/30 dark:bg-black/10 backdrop-blur-md rounded-2xl h-44 border border-white/20 dark:border-white/5"
      />
    </div>

    <!-- 空状态 -->
    <div
      v-else-if="items.length === 0"
      class="text-center py-16 animate-fade-in"
    >
      <div class="w-16 h-16 mx-auto bg-gray-50/50 dark:bg-gray-800/50 rounded-full flex items-center justify-center mb-4 shadow-sm border border-white/40 dark:border-white/5">
        <Settings class="w-8 h-8 text-gray-400 dark:text-gray-500" />
      </div>
      <p class="text-gray-500 dark:text-gray-400 text-sm font-medium">还没有任何 Prompt Item，点击右上角新建一个吧</p>
    </div>

    <!-- Prompt Item 卡片网格 -->
    <div v-else class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="item in items"
        :key="item.id"
        @click="openItemDetail(item)"
        class="group cursor-pointer bg-white/40 dark:bg-[#2c2c2e]/40 backdrop-blur-lg p-5 rounded-2xl hover:bg-white/60 dark:hover:bg-[#2c2c2e]/60 transition-all duration-300 border border-white/40 dark:border-white/10 flex flex-col relative overflow-hidden"
      >
        <!-- 右上角悬浮操作区 -->
        <div class="absolute top-4 right-4 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button @click.stop="openEditDialog(item)" class="p-1.5 text-gray-400 hover:text-blue-500 transition-colors" title="编辑">
            <Edit class="w-4 h-4" />
          </button>
          <button @click.stop="handleForkItem(item)" class="p-1.5 text-gray-400 hover:text-purple-500 transition-colors" title="基于此 Prompt 新建">
            <Sparkles class="w-4 h-4" />
          </button>
          <button @click.stop="handleDeleteItem(item.id)" class="p-1.5 text-gray-400 hover:text-red-500 transition-colors" title="删除">
            <Trash2 class="w-4 h-4" />
          </button>
        </div>

        <h4 class="text-base font-semibold mb-2 text-gray-800 dark:text-gray-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors pr-20">
          {{ item.name }}
        </h4>
        <p class="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-3 leading-relaxed min-h-[32px]">
          {{ item.description || '无描述' }}
        </p>

        <div class="text-xs text-gray-600 dark:text-gray-300 font-mono bg-gray-100/50 dark:bg-black/30 rounded-lg p-2.5 line-clamp-3 mb-4 flex-1 min-h-[56px]">
          {{ item.current_prompt || '无 Prompt' }}
        </div>

        <div class="flex items-center justify-between mt-auto">
          <span
            class="text-[11px] font-semibold px-2 py-1 rounded-full"
            :class="ratingClass(item.effect_rating)"
          >
            {{ ratingLabel(item.effect_rating) }}
          </span>
          <div class="text-[11px] text-gray-400 dark:text-gray-500">
            {{ new Date(item.updated_at).toLocaleDateString() }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
