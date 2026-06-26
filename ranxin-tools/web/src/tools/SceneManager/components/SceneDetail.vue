<script setup lang="ts">
import { ref, onMounted, computed, nextTick } from 'vue'
import { X, Copy, Check, UploadCloud, Trash2, Image as ImageIcon, ChevronDown, Plus, X as XIcon } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useClipboard } from '@vueuse/core'

const props = defineProps<{
  scene: any
}>()

const visible = usePopupVisible()
const { close } = usePopupMethods()
const { copy, copied } = useClipboard()

const images = ref<any[]>([])
const results = ref<any[]>([])
const loading = ref(true)
const uploading = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

const activeResultId = ref<string | null>(null)
const activeResultImages = ref<any[]>([])
const loadingResultImages = ref(false)
const resultDropdownOpen = ref(false)

const showCreateResult = ref(false)
const createResultForm = ref({ name: '', notes: '' })
const creatingResult = ref(false)

const activeResult = computed(() => {
  if (!activeResultId.value) return null
  return results.value.find(r => r.id === activeResultId.value) || null
})

onMounted(async () => {
  await fetchData()
})

async function fetchData() {
  if (!props.scene?.id) return
  loading.value = true
  try {
    const [sceneRes, resultsRes] = await Promise.all([
      apiClient.get(`/scenes/${props.scene.id}`),
      apiClient.get(`/scenes/${props.scene.id}/results`)
    ])
    images.value = (sceneRes as any).images || []
    results.value = resultsRes as any[] || []
    if (results.value.length > 0) {
      activeResultId.value = results.value[0].id
      await loadResultImages(results.value[0].id)
    }
  } catch (e) {
    console.error('Failed to fetch scene details', e)
  } finally {
    loading.value = false
  }
}

async function loadResultImages(resultId: string) {
  if (!props.scene?.id) return
  loadingResultImages.value = true
  try {
    const res: any = await apiClient.get(`/scenes/${props.scene.id}/results/${resultId}`)
    activeResultImages.value = res.images || []
  } catch (e) {
    console.error('Failed to fetch result images', e)
    activeResultImages.value = []
  } finally {
    loadingResultImages.value = false
  }
}

function selectResult(resultId: string) {
  activeResultId.value = resultId
  resultDropdownOpen.value = false
  loadResultImages(resultId)
}

async function createNewResult() {
  if (!props.scene?.id || !createResultForm.value.name.trim()) return
  creatingResult.value = true
  try {
    const newResult: any = await apiClient.post(`/scenes/${props.scene.id}/results`, {
      name: createResultForm.value.name,
      notes: createResultForm.value.notes,
      result_meta: {}
    })
    createResultForm.value = { name: '', notes: '' }
    showCreateResult.value = false
    await fetchData()
    if (newResult?.id) {
      activeResultId.value = newResult.id
      await loadResultImages(newResult.id)
    }
  } catch (e) {
    console.error('Failed to create result', e)
    alert('创建失败，请重试')
  } finally {
    creatingResult.value = false
  }
}

function openCreateResult() {
  resultDropdownOpen.value = false
  showCreateResult.value = true
}

function triggerUpload() {
  fileInput.value?.click()
}

async function handleFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !props.scene?.id) return
  
  target.value = ''
  uploading.value = true

  try {
    const { upload_url, cos_key, cos_url }: any = await apiClient.post(`/scenes/${props.scene.id}/upload-url`, {
      filename: file.name,
      content_type: file.type
    })

    const res = await fetch(upload_url, {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': file.type }
    })
    
    if (!res.ok) throw new Error(`Upload failed with status ${res.status}`)

    await apiClient.post(`/scenes/${props.scene.id}/images`, {
      cos_key, cos_url, filename: file.name, caption: null
    })

    await fetchData()
  } catch (e) {
    console.error('Upload failed', e)
    alert('上传失败，请重试')
  } finally {
    uploading.value = false
  }
}

async function deleteImage(imgId: string) {
  if (!props.scene?.id) return
  if (!confirm('确定删除此例图吗？')) return
  
  try {
    await apiClient.delete(`/scenes/${props.scene.id}/images/${imgId}`)
    await fetchData()
  } catch (e) {
    console.error('Delete failed', e)
  }
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-[100] flex items-start justify-center pt-20 pb-6 px-4 bg-black/40 backdrop-blur-md animate-fade-in">
    <div class="w-full max-w-[90rem] relative animate-slide-up flex flex-col h-[calc(100vh-6.5rem)] bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-3xl rounded-[2rem] shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
      
      <div class="flex items-center justify-between px-8 py-5 border-b border-gray-200/50 dark:border-white/10 shrink-0 bg-white/40 dark:bg-black/20">
        <div>
          <h3 class="text-xl font-bold text-gray-900 dark:text-white tracking-tight">
            {{ scene?.name || '场景详情' }}
          </h3>
          <p class="text-xs text-gray-500 dark:text-gray-400 font-medium mt-1">{{ scene?.description || '暂无描述' }}</p>
        </div>
        <button @click="close" class="p-2 bg-gray-200/50 dark:bg-gray-700/50 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 rounded-full transition-colors focus:outline-none shadow-sm">
          <X class="w-5 h-5" />
        </button>
      </div>
      
      <div v-if="loading" class="flex-1 flex items-center justify-center">
        <div class="animate-spin rounded-full h-10 w-10 border-3 border-gray-300 border-t-blue-500" />
      </div>

      <div v-else class="flex-1 flex overflow-hidden">
        
        <div class="w-[500px] shrink-0 border-r border-gray-200/50 dark:border-white/10 p-6 bg-gray-50/50 dark:bg-black/20 flex flex-col min-h-0">
          
          <section class="flex-1 flex flex-col min-h-0 mb-4">
            <div class="flex items-center justify-between mb-3 shrink-0">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">Prompt 模板</h4>
              <button 
                @click="copy(scene?.prompt_template || '')"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
              >
                <Check v-if="copied" class="w-3.5 h-3.5" />
                <Copy v-else class="w-3.5 h-3.5" />
                {{ copied ? '已复制' : '复制' }}
              </button>
            </div>
            <div class="bg-gray-100/80 dark:bg-black/40 border border-gray-200/50 dark:border-white/5 rounded-xl p-4 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
              <pre class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed">{{ scene?.prompt_template || '未设置 Prompt' }}</pre>
            </div>
          </section>

          <section class="shrink-0">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">参考例图 ({{ images.length }})</h4>
              <input type="file" ref="fileInput" class="hidden" accept="image/*" @change="handleFileSelect" />
            </div>
            
            <div class="w-full h-72 rounded-xl border border-gray-200/50 dark:border-white/10 bg-gray-100/50 dark:bg-black/30 p-3 overflow-y-auto custom-scrollbar">
              <div v-if="images.length === 0" class="h-full flex items-center justify-center">
                <button 
                  @click="triggerUpload"
                  :disabled="uploading"
                  class="w-28 h-28 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-600 flex flex-col items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800/50 hover:border-blue-500 hover:text-blue-500 transition-colors text-gray-400 relative"
                >
                  <div v-if="uploading" class="absolute inset-0 bg-white/80 dark:bg-black/60 flex items-center justify-center rounded-xl z-10 backdrop-blur-sm">
                    <div class="animate-spin rounded-full h-5 w-5 border-2 border-gray-400 border-t-blue-500" />
                  </div>
                  <UploadCloud class="w-8 h-8 mb-1" />
                  <span class="text-xs font-semibold">上传例图</span>
                </button>
              </div>
              <div v-else class="grid grid-cols-4 gap-2 content-start">
                <div 
                  v-for="img in images" 
                  :key="img.id"
                  class="aspect-square rounded-lg overflow-hidden relative group border border-gray-200/50 dark:border-white/10 shadow-sm"
                >
                  <img :src="img.cos_url" class="w-full h-full object-cover" />
                  <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                    <a :href="img.cos_url" target="_blank" class="p-1 bg-white/20 hover:bg-white/40 rounded-full text-white backdrop-blur-md transition-colors" title="查看">
                      <ImageIcon class="w-3.5 h-3.5" />
                    </a>
                    <button @click="deleteImage(img.id)" class="p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white backdrop-blur-md transition-colors" title="删除">
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <button 
                  @click="triggerUpload"
                  :disabled="uploading"
                  class="aspect-square rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-600 flex flex-col items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800/50 hover:border-blue-500 hover:text-blue-500 transition-colors text-gray-400 relative"
                >
                  <div v-if="uploading" class="absolute inset-0 bg-white/80 dark:bg-black/60 flex items-center justify-center rounded-lg z-10 backdrop-blur-sm">
                    <div class="animate-spin rounded-full h-4 w-4 border-2 border-gray-400 border-t-blue-500" />
                  </div>
                  <UploadCloud class="w-5 h-5 mb-0.5" />
                  <span class="text-[10px] font-semibold">上传</span>
                </button>
              </div>
            </div>
          </section>

        </div>

        <div class="flex-1 flex flex-col overflow-hidden">
          
          <div class="px-6 py-4 border-b border-gray-200/50 dark:border-white/10 flex items-center justify-between bg-white/30 dark:bg-black/20 shrink-0">
            <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">推演结果</h4>
            
            <div class="flex items-center gap-2">
              <button
                @click="openCreateResult"
                class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg text-xs font-semibold transition-colors"
              >
                <Plus class="w-4 h-4" />
                新建结果
              </button>
              
              <div v-if="results.length > 0" class="relative">
                <button 
                  @click="resultDropdownOpen = !resultDropdownOpen"
                  class="flex items-center gap-2 px-3 py-1.5 bg-gray-100 dark:bg-gray-800/50 hover:bg-gray-200 dark:hover:bg-gray-700/50 rounded-lg text-sm text-gray-700 dark:text-gray-200 transition-colors"
                >
                  <span class="max-w-[200px] truncate">{{ activeResult?.name || '选择结果' }}</span>
                  <ChevronDown class="w-4 h-4 transition-transform" :class="{ 'rotate-180': resultDropdownOpen }" />
                </button>
                
                <div 
                  v-if="resultDropdownOpen"
                  class="absolute right-0 top-full mt-1 w-56 max-h-60 overflow-y-auto bg-white dark:bg-[#2c2c2e] rounded-xl shadow-xl border border-gray-200/50 dark:border-white/10 z-10 custom-scrollbar"
                >
                  <div
                    v-for="res in results"
                    :key="res.id"
                    @click="selectResult(res.id)"
                    class="px-4 py-2.5 text-sm cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700/50 transition-colors"
                    :class="{ 'bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400': activeResultId === res.id }"
                  >
                    <div class="font-medium truncate">{{ res.name }}</div>
                    <div class="text-xs text-gray-400 mt-0.5">{{ new Date(res.created_at).toLocaleDateString() }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            
            <div v-if="showCreateResult" class="mb-6 p-5 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/50 dark:border-blue-500/30 rounded-xl animate-slide-up">
              <div class="flex items-center justify-between mb-4">
                <h5 class="font-bold text-gray-800 dark:text-gray-100 text-sm">新建推演结果</h5>
                <button @click="showCreateResult = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
                  <XIcon class="w-4 h-4" />
                </button>
              </div>
              <div class="space-y-3">
                <div>
                  <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">结果名称</label>
                  <input 
                    v-model="createResultForm.name" 
                    type="text" 
                    placeholder="例如：V1 设定推演"
                    class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors"
                  />
                </div>
                <div>
                  <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1">备注说明（可选）</label>
                  <input 
                    v-model="createResultForm.notes" 
                    type="text" 
                    placeholder="简要描述本次推演的特点或版本"
                    class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors"
                  />
                </div>
                <div class="flex justify-end gap-2 pt-1">
                  <button 
                    @click="showCreateResult = false"
                    class="px-4 py-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
                  >
                    取消
                  </button>
                  <button 
                    @click="createNewResult"
                    :disabled="creatingResult || !createResultForm.name.trim()"
                    class="px-4 py-1.5 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                  >
                    <div v-if="creatingResult" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
                    创建结果
                  </button>
                </div>
              </div>
            </div>

            <div v-if="results.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400">
              <ImageIcon class="w-16 h-16 mb-4 opacity-30" />
              <p class="text-sm mb-3">还没有任何推演结果</p>
              <button
                @click="openCreateResult"
                class="flex items-center gap-1.5 px-4 py-2 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg text-sm font-semibold transition-colors"
              >
                <Plus class="w-4 h-4" />
                创建第一个结果
              </button>
            </div>

            <div v-else-if="loadingResultImages" class="h-full flex items-center justify-center">
              <div class="animate-spin rounded-full h-8 w-8 border-2 border-gray-300 border-t-blue-500" />
            </div>

            <div v-else-if="activeResultImages.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400">
              <ImageIcon class="w-12 h-12 mb-3 opacity-30" />
              <p class="text-sm">本次推演没有关联图片</p>
              <p v-if="activeResult?.notes" class="text-xs mt-4 max-w-md text-center text-gray-500">{{ activeResult.notes }}</p>
            </div>

            <div v-else class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              <a
                v-for="img in activeResultImages"
                :key="img.id"
                :href="img.cos_url"
                target="_blank"
                class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 block hover:border-blue-500/50 transition-all group relative shadow-sm"
              >
                <img :src="img.cos_url" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                <div class="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
                  <span class="text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity font-medium">查看大图</span>
                </div>
              </a>
            </div>

          </div>
        </div>

      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(156, 163, 175, 0.4);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(107, 114, 128, 0.6);
}
</style>
