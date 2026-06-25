<script setup lang="ts">
import { ref, watch } from 'vue'
import { X, Play, Trash2, Plus, ArrowLeft } from 'lucide-vue-next'
import { apiClient } from '@/composables/useApi'

const props = defineProps<{
  show: boolean
  sceneId: string | null
}>()

const emit = defineEmits(['close'])

const results = ref<any[]>([])
const loading = ref(false)
const viewingResult = ref<any | null>(null)
const viewingDetails = ref<any | null>(null)
const loadingDetails = ref(false)

const showCreateForm = ref(false)
const createForm = ref({ name: '', notes: '' })

watch(() => props.show, async (newVal) => {
  if (newVal && props.sceneId) {
    viewingResult.value = null
    showCreateForm.value = false
    await fetchResults()
  } else {
    results.value = []
  }
})

async function fetchResults() {
  if (!props.sceneId) return
  loading.value = true
  try {
    results.value = await apiClient.get(`/scenes/${props.sceneId}/results`)
  } catch (e) {
    console.error('Failed to fetch results', e)
  } finally {
    loading.value = false
  }
}

async function createResult() {
  if (!props.sceneId || !createForm.value.name.trim()) return
  try {
    await apiClient.post(`/scenes/${props.sceneId}/results`, {
      name: createForm.value.name,
      notes: createForm.value.notes,
      result_meta: {}
    })
    createForm.value = { name: '', notes: '' }
    showCreateForm.value = false
    await fetchResults()
  } catch (e) {
    console.error('Failed to create result', e)
  }
}

async function viewResult(resInfo: any) {
  if (!props.sceneId) return
  viewingResult.value = resInfo
  loadingDetails.value = true
  try {
    const res: any = await apiClient.get(`/scenes/${props.sceneId}/results/${resInfo.id}`)
    viewingDetails.value = res
  } catch (e) {
    console.error('Failed to fetch result details', e)
  } finally {
    loadingDetails.value = false
  }
}

async function deleteResult(resId: string) {
  if (!props.sceneId) return
  if (!confirm('确定要删除这条推演记录吗？')) return
  try {
    await apiClient.delete(`/scenes/${props.sceneId}/results/${resId}`)
    await fetchResults()
  } catch (e) {
    console.error('Delete failed', e)
  }
}
</script>

<template>
  <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
    <div class="moon-dialog w-full max-w-4xl relative animate-slide-up flex flex-col h-[85vh]">
      <!-- 头部 -->
      <div class="flex items-center justify-between p-6 border-b border-white/10 shrink-0">
        <div class="flex items-center gap-3">
          <button v-if="viewingResult" @click="viewingResult = null" class="p-1 hover:bg-white/10 rounded-full transition-colors mr-2">
            <ArrowLeft class="w-5 h-5 text-moon-mute" />
          </button>
          <Play class="w-5 h-5 text-azure-light" />
          <h3 class="font-serif text-xl font-bold text-moon">
            {{ viewingResult ? '推演详情 - ' + viewingResult.name : '推演记录' }}
          </h3>
        </div>
        <button @click="$emit('close')" class="text-moon-mute hover:text-azure-light transition-colors">
          <X class="w-6 h-6" />
        </button>
      </div>
      
      <!-- 主体：列表模式 -->
      <div v-if="!viewingResult" class="flex-1 overflow-y-auto p-6 custom-scrollbar flex flex-col gap-6">
        
        <!-- 头部操作区 -->
        <div class="flex justify-between items-center">
          <p class="text-sm text-moon-mute">管理历史推演结果</p>
          <button 
            v-if="!showCreateForm"
            @click="showCreateForm = true"
            class="flex items-center gap-2 px-4 py-2 bg-azure-light/20 text-azure-light hover:bg-azure-light hover:text-ink-deep font-serif font-bold text-sm transition-colors border border-azure-light/50"
          >
            <Plus class="w-4 h-4" /> 新建记录
          </button>
        </div>

        <!-- 创建表单 -->
        <div v-if="showCreateForm" class="p-5 border border-azure-light/30 bg-azure-light/5 rounded-xl space-y-4 animate-slide-up">
          <div>
            <label class="block text-sm font-bold text-moon mb-1">记录名称</label>
            <input v-model="createForm.name" type="text" class="w-full bg-ink-deep/50 border border-white/20 rounded px-3 py-1.5 text-moon focus:border-azure-light focus:outline-none" placeholder="例如：V1 设定推演" />
          </div>
          <div>
            <label class="block text-sm font-bold text-moon mb-1">备注说明</label>
            <input v-model="createForm.notes" type="text" class="w-full bg-ink-deep/50 border border-white/20 rounded px-3 py-1.5 text-moon focus:border-azure-light focus:outline-none" placeholder="可选" />
          </div>
          <div class="flex justify-end gap-3 pt-2">
            <button @click="showCreateForm = false" class="text-sm text-moon-mute hover:text-moon px-3 py-1">取消</button>
            <button @click="createResult" class="px-4 py-1.5 bg-azure-light text-ink-deep font-bold text-sm transition-colors hover:bg-white">保存记录</button>
          </div>
        </div>

        <!-- 列表内容 -->
        <div v-if="loading" class="text-center py-10 text-moon-mute">加载中...</div>
        <div v-else-if="results.length === 0 && !showCreateForm" class="text-center py-20 text-moon-mute border-2 border-dashed border-white/10 rounded-xl">
          <Play class="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>暂无推演记录</p>
        </div>
        <div v-else class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div 
            v-for="res in results" 
            :key="res.id"
            class="p-4 border border-white/10 rounded-xl bg-white/5 hover:border-azure-light/50 transition-colors flex flex-col group cursor-pointer"
            @click="viewResult(res)"
          >
            <h4 class="font-bold text-moon group-hover:text-azure-light transition-colors">{{ res.name }}</h4>
            <p class="text-xs text-moon-dim mt-2 line-clamp-2 min-h-[32px]">{{ res.notes || '无备注' }}</p>
            <div class="flex items-center justify-between mt-4 border-t border-white/5 pt-3">
              <span class="text-xs text-moon-mute">{{ new Date(res.created_at).toLocaleDateString() }}</span>
              <button @click.stop="deleteResult(res.id)" class="text-moon-mute hover:text-red-400 p-1">
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 主体：详情模式 -->
      <div v-else class="flex-1 overflow-y-auto p-6 custom-scrollbar bg-ink-deep/30">
        <div v-if="loadingDetails" class="text-center py-20 text-moon-mute">加载详情中...</div>
        <div v-else-if="viewingDetails" class="space-y-8">
          
          <div class="bg-white/5 p-5 border border-white/10 rounded-xl">
            <h4 class="font-bold text-moon text-lg mb-2">基本信息</h4>
            <p class="text-sm text-moon-mute mb-1"><span class="font-bold text-moon-dim">名称：</span>{{ viewingDetails.result.name }}</p>
            <p class="text-sm text-moon-mute"><span class="font-bold text-moon-dim">备注：</span>{{ viewingDetails.result.notes || '无' }}</p>
          </div>

          <div class="bg-white/5 p-5 border border-white/10 rounded-xl">
            <div class="flex items-center justify-between mb-4">
              <h4 class="font-bold text-moon text-lg">推演产出图片</h4>
              <span class="text-xs text-moon-mute">{{ viewingDetails.images?.length || 0 }} 张</span>
            </div>
            
            <div v-if="!viewingDetails.images || viewingDetails.images.length === 0" class="text-sm text-moon-mute italic">
              本次推演没有关联图片
            </div>
            <div v-else class="grid grid-cols-2 md:grid-cols-4 gap-4">
              <a 
                v-for="img in viewingDetails.images" 
                :key="img.id"
                :href="img.cos_url"
                target="_blank"
                class="aspect-square rounded-xl overflow-hidden border border-white/20 block hover:border-azure-light transition-colors relative group"
              >
                <img :src="img.cos_url" class="w-full h-full object-cover" />
                <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-xs text-white">
                  点击查看大图
                </div>
              </a>
            </div>
          </div>
          
          <div class="bg-white/5 p-5 border border-white/10 rounded-xl">
            <h4 class="font-bold text-moon text-lg mb-4">元数据 (JSON)</h4>
            <pre class="text-xs text-azure-light font-mono bg-ink-deep p-4 rounded overflow-x-auto border border-white/5">{{ JSON.stringify(viewingDetails.result.result_meta || {}, null, 2) }}</pre>
          </div>

        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.05);
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(135, 206, 235, 0.3); /* azure matching */
  border-radius: 3px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(135, 206, 235, 0.6);
}
</style>
