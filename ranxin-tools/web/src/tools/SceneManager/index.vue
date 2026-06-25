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
        class="px-6 py-2.5 bg-gold/10 text-gold font-serif font-bold tracking-wider cursor-pointer hover:bg-gold hover:text-ink-deep transition-all"
        style="border: 1px solid var(--color-gold);"
      >
        ◇ 立即创建
      </button>
    </div>

    <!-- 场景卡片网格：对话框化 + 金箔 hover -->
    <div v-else class="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="scene in scenes"
        :key="scene.id"
        class="group moon-dialog p-5 hover-lift transition-all duration-300 hover:border-gold/40 cursor-pointer"
      >
        <h4 class="font-serif font-bold mb-2 text-moon group-hover:text-gold transition-colors tracking-wide">
          {{ scene.name }}
        </h4>
        <p class="text-sm text-moon-dim line-clamp-2 mb-4 leading-relaxed">
          {{ scene.description || '无描述' }}
        </p>
        <div class="flex items-center justify-between mt-auto">
          <div class="text-xs text-moon-mute font-sans tracking-wider">
            {{ new Date(scene.updated_at).toLocaleDateString() }}
          </div>
          <div class="flex gap-2">
            <button
              class="p-1.5 text-moon-mute cursor-pointer hover:text-gold transition-colors"
              style="border: 1px solid transparent;"
              title="管理图片"
            >
              <ImageIcon class="w-4 h-4" />
            </button>
            <button
              class="p-1.5 text-moon-mute cursor-pointer hover:text-azure-light transition-colors"
              style="border: 1px solid transparent;"
              title="推演记录"
            >
              <Play class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
