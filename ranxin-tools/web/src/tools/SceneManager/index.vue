<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { apiClient } from '@/composables/useApi'
import { Plus, Settings, Play, Image as ImageIcon, Copy, Trash2, Edit } from 'lucide-vue-next'

import SceneDialog from './components/SceneDialog.vue'
import ImageManager from './components/ImageManager.vue'
import ResultManager from './components/ResultManager.vue'

const scenes = ref<any[]>([])
const loading = ref(true)

// Dialog states
const showSceneDialog = ref(false)
const showImageManager = ref(false)
const showResultManager = ref(false)

const activeScene = ref<any | null>(null)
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

function openCreateDialog() {
  activeScene.value = null
  showSceneDialog.value = true
}

function openEditDialog(scene: any) {
  activeScene.value = scene
  showSceneDialog.value = true
}

async function handleSaveScene(data: any) {
  try {
    if (activeScene.value) {
      await apiClient.put(`/scenes/${activeScene.value.id}`, data)
    } else {
      await apiClient.post('/scenes', data)
    }
    showSceneDialog.value = false
    await fetchScenes()
  } catch (e) {
    console.error('Failed to save scene', e)
  }
}

async function handleCloneScene(id: string) {
  try {
    await apiClient.post(`/scenes/${id}/clone`)
    await fetchScenes()
  } catch (e) {
    console.error('Failed to clone scene', e)
  }
}

async function handleDeleteScene(id: string) {
  if (!confirm('确定要删除这个场景吗？相关的图片和推演记录也会被删除。')) return
  try {
    await apiClient.delete(`/scenes/${id}`)
    await fetchScenes()
  } catch (e) {
    console.error('Failed to delete scene', e)
  }
}

function openImageManager(id: string) {
  activeSceneId.value = id
  showImageManager.value = true
}

function openResultManager(id: string) {
  activeSceneId.value = id
  showResultManager.value = true
}
</script>

<template>
  <div class="space-y-6">
    <!-- 标题栏：对话框样式 + 金箔 CTA -->
    <div class="flex items-center justify-between moon-dialog p-5 animate-slide-up">
      <div>
        <h3 class="font-serif text-lg font-bold text-moon flex items-center gap-3 tracking-wide">
          <span class="text-gold">◇</span>
          场景列表
        </h3>
        <p class="text-xs text-moon-mute mt-1.5">管理 Agent Prompt 场景模板</p>
      </div>
      <!-- 新建按钮：金箔底 + 墨黑字 -->
      <button
        @click="openCreateDialog"
        class="flex items-center gap-2 px-5 py-2.5 bg-gold text-ink-deep font-serif font-bold tracking-wider cursor-pointer hover:shadow-gold-glow hover:bg-gold-bright transition-all text-sm"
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
        class="animate-pulse moon-dialog h-32"
      />
    </div>

    <!-- 空状态：对话框化 -->
    <div
      v-else-if="scenes.length === 0"
      class="text-center py-20 moon-dialog animate-fade-in"
    >
      <Settings class="w-12 h-12 text-moon-mute mx-auto mb-4" />
      <p class="font-serif text-moon mb-2 tracking-wide">暂无场景</p>
      <p class="text-sm text-moon-mute mb-6">开始创建你的第一个场景参数配置</p>
      <button
        @click="openCreateDialog"
        class="px-6 py-2.5 bg-gold/10 text-gold font-serif font-bold tracking-wider cursor-pointer hover:bg-gold hover:text-ink-deep transition-all"
        style="border: 1px solid var(--color-gold);"
      >
        ◇ 立即创建
      </button>
    </div>

    <!-- 场景卡片网格 -->
    <div v-else class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="scene in scenes"
        :key="scene.id"
        class="group moon-dialog p-5 hover-lift transition-all duration-300 hover:border-gold/40 flex flex-col relative"
      >
        <!-- 右上角悬浮操作区（编辑、克隆、删除） -->
        <div class="absolute top-4 right-4 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
          <button @click="openEditDialog(scene)" class="p-1.5 text-moon-mute hover:text-gold transition-colors" title="编辑">
            <Edit class="w-3.5 h-3.5" />
          </button>
          <button @click="handleCloneScene(scene.id)" class="p-1.5 text-moon-mute hover:text-azure-light transition-colors" title="克隆">
            <Copy class="w-3.5 h-3.5" />
          </button>
          <button @click="handleDeleteScene(scene.id)" class="p-1.5 text-moon-mute hover:text-red-400 transition-colors" title="删除">
            <Trash2 class="w-3.5 h-3.5" />
          </button>
        </div>

        <h4 class="font-serif font-bold mb-2 text-moon group-hover:text-gold transition-colors tracking-wide pr-20">
          {{ scene.name }}
        </h4>
        <p class="text-sm text-moon-dim line-clamp-2 mb-4 leading-relaxed min-h-[40px]">
          {{ scene.description || '无描述' }}
        </p>
        <div class="flex items-center justify-between mt-auto border-t border-white/10 pt-4">
          <div class="text-xs text-moon-mute font-sans tracking-wider">
            {{ new Date(scene.updated_at).toLocaleDateString() }}
          </div>
          <div class="flex gap-2">
            <button
              @click="openImageManager(scene.id)"
              class="p-1.5 text-moon-mute cursor-pointer hover:text-gold transition-colors"
              title="管理图片"
            >
              <ImageIcon class="w-4 h-4" />
            </button>
            <button
              @click="openResultManager(scene.id)"
              class="p-1.5 text-moon-mute cursor-pointer hover:text-azure-light transition-colors"
              title="推演记录"
            >
              <Play class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 弹窗组件 -->
    <SceneDialog
      :show="showSceneDialog"
      :scene="activeScene"
      @close="showSceneDialog = false"
      @save="handleSaveScene"
    />
    
    <ImageManager
      :show="showImageManager"
      :scene-id="activeSceneId"
      @close="showImageManager = false"
    />
    
    <ResultManager
      :show="showResultManager"
      :scene-id="activeSceneId"
      @close="showResultManager = false"
    />
  </div>
</template>
