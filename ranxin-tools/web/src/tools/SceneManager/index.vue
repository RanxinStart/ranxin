<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { apiClient } from '@/composables/useApi'
import { Plus, Settings, Play, Image as ImageIcon, Copy, Trash2, Edit } from 'lucide-vue-next'

import { useFunctionComponent } from '@stardev/fn-component-gen'

const scenes = ref<any[]>([])
const loading = ref(true)

const activeSceneId = ref<string | null>(null)

onMounted(async () => {
  await fetchScenes()
})

async function fetchScenes() {
  loading.value = true
  try {
    scenes.value = await apiClient.get('/scenes')
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

async function openCreateDialog() {
  const result = await useFunctionComponent({
    component: (await import('./components/SceneDialog.vue')).default,
  })
  if (result) {
    try {
      await apiClient.post('/scenes', result)
      await fetchScenes()
    } catch (e) {
      console.error('Failed to create scene', e)
    }
  }
}

async function openEditDialog(scene: any) {
  const result = await useFunctionComponent({
    component: (await import('./components/SceneDialog.vue')).default,
    props: { scene }
  })
  if (result) {
    try {
      await apiClient.put(`/scenes/${scene.id}`, result)
      await fetchScenes()
    } catch (e) {
      console.error('Failed to update scene', e)
    }
  }
}

async function handleCloneScene(id: string) {
  try {
    await apiClient.post(`/scenes/${id}/clone`, {})
    await fetchScenes()
  } catch (e) {
    console.error('Failed to clone scene', e)
  }
}

async function handleDeleteScene(id: string) {
  if (!confirm('确定要删除这个场景吗？这会同时删除关联的全部推演记录和图片，操作不可逆转！')) return
  try {
    await apiClient.delete(`/scenes/${id}`)
    await fetchScenes()
  } catch (e) {
    console.error('Delete failed', e)
  }
}

// 统一打开二级详情面板
async function openSceneDetail(scene: any) {
  await useFunctionComponent({
    component: (await import('./components/SceneDetail.vue')).default,
    props: {
      scene
    }
  })
}
</script>

<template>
  <div class="space-y-6 mt-2">
    <!-- 右上角操作区 -->
    <div class="flex items-center justify-end">
      <!-- 新建按钮 -->
      <button
        @click="openCreateDialog"
        class="flex items-center gap-2 px-4 py-2 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-xl hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm focus:outline-none"
      >
        <Plus class="w-4 h-4" />
        新建场景
      </button>
    </div>

    <!-- 加载骨架屏 -->
    <div v-if="loading" class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="i in 3"
        :key="i"
        class="animate-pulse bg-white/30 dark:bg-black/10 backdrop-blur-md rounded-2xl h-36 border border-white/20 dark:border-white/5"
      />
    </div>

    <!-- 空状态 -->
    <div
      v-else-if="scenes.length === 0"
      class="text-center py-16 animate-fade-in"
    >
      <div class="w-16 h-16 mx-auto bg-gray-50/50 dark:bg-gray-800/50 rounded-full flex items-center justify-center mb-4 shadow-sm border border-white/40 dark:border-white/5">
        <Settings class="w-8 h-8 text-gray-400 dark:text-gray-500" />
      </div>
      <p class="text-gray-500 dark:text-gray-400 text-sm font-medium">还没有任何场景哦，点击右上角新建一个吧</p>
    </div>

    <!-- 场景卡片网格 -->
    <div v-else class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <!-- 点击卡片打开详情面板 -->
      <div
        v-for="scene in scenes"
        :key="scene.id"
        @click="openSceneDetail(scene)"
        class="group cursor-pointer bg-white/40 dark:bg-[#2c2c2e]/40 backdrop-blur-lg p-5 rounded-2xl hover:bg-white/60 dark:hover:bg-[#2c2c2e]/60 transition-all duration-300 border border-white/40 dark:border-white/10 flex flex-col relative overflow-hidden"
      >
        <!-- 右上角悬浮操作区（编辑、克隆、删除）：注意增加 @click.stop 阻止事件冒泡到卡片详情 -->
        <div class="absolute top-4 right-4 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button @click.stop="openEditDialog(scene)" class="p-1.5 text-gray-400 hover:text-blue-500 transition-colors" title="编辑">
            <Edit class="w-4 h-4" />
          </button>
          <button @click.stop="handleCloneScene(scene.id)" class="p-1.5 text-gray-400 hover:text-green-500 transition-colors" title="克隆">
            <Copy class="w-4 h-4" />
          </button>
          <button @click.stop="handleDeleteScene(scene.id)" class="p-1.5 text-gray-400 hover:text-red-500 transition-colors" title="删除">
            <Trash2 class="w-4 h-4" />
          </button>
        </div>

        <h4 class="text-base font-semibold mb-2 text-gray-800 dark:text-gray-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors pr-20">
          {{ scene.name }}
        </h4>
        <p class="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-4 leading-relaxed flex-1 min-h-[36px]">
          {{ scene.description || '无描述' }}
        </p>
        
        <div class="flex items-center justify-between mt-auto">
          <div class="text-[11px] text-gray-400 dark:text-gray-500">
            {{ new Date(scene.updated_at).toLocaleDateString() }}
          </div>
          <div class="text-[11px] font-medium text-blue-500/70 opacity-0 group-hover:opacity-100 transition-opacity">
            查看详情 &rarr;
          </div>
        </div>
      </div>
    </div>

    <!-- 表单弹窗组件保留 -->
    <SceneForm
      :show="showCreateDialog"
      :scene="activeScene"
      @close="showCreateDialog = false"
      @submit="handleFormSubmit"
    />
    
    <SceneForm
      :show="showEditDialog"
      :scene="activeScene"
      @close="showEditDialog = false"
      @submit="handleFormSubmit"
    />
  </div>
</template>
