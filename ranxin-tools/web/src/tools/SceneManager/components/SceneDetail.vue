<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { X, Copy, Check, UploadCloud, Trash2, Image as ImageIcon } from 'lucide-vue-next'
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
  } catch (e) {
    console.error('Failed to fetch scene details', e)
  } finally {
    loading.value = false
  }
}

// 图片上传处理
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
  <div v-if="visible" class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 bg-black/40 backdrop-blur-md animate-fade-in">
    <!-- 弹窗容器（类 iOS Modal 呈现：移动端自下而上，PC端居中大弹窗） -->
    <div class="w-full sm:max-w-4xl relative animate-slide-up flex flex-col h-[90vh] sm:h-[85vh] bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-3xl rounded-t-[2rem] sm:rounded-[2rem] shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
      
      <!-- 头部 -->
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
      
      <!-- 主体内容 -->
      <div class="flex-1 overflow-y-auto p-8 custom-scrollbar space-y-10">
        
        <!-- 骨架屏 -->
        <div v-if="loading" class="animate-pulse space-y-8">
          <div class="h-32 bg-gray-200/50 dark:bg-gray-800/50 rounded-2xl"></div>
          <div class="h-24 bg-gray-200/50 dark:bg-gray-800/50 rounded-2xl"></div>
          <div class="h-48 bg-gray-200/50 dark:bg-gray-800/50 rounded-2xl"></div>
        </div>

        <template v-else>
          <!-- Section 1: Prompt -->
          <section>
            <div class="flex items-center justify-between mb-3">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">Prompt 模板</h4>
              <button 
                @click="copy(scene?.prompt_template || '')"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
              >
                <Check v-if="copied" class="w-3.5 h-3.5" />
                <Copy v-else class="w-3.5 h-3.5" />
                {{ copied ? '已复制' : '复制内容' }}
              </button>
            </div>
            <div class="bg-gray-100/50 dark:bg-black/30 border border-gray-200/50 dark:border-white/5 rounded-2xl p-4">
              <pre class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed">{{ scene?.prompt_template || '未设置 Prompt' }}</pre>
            </div>
          </section>

          <!-- Section 2: 例图 (Example Images) -->
          <section>
            <div class="flex items-center justify-between mb-3">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">参考例图 ({{ images.length }})</h4>
              <!-- 隐藏的文件选择器 -->
              <input type="file" ref="fileInput" class="hidden" accept="image/*" @change="handleFileSelect" />
            </div>
            
            <div class="flex flex-wrap gap-4">
              <!-- 图片卡片 -->
              <div 
                v-for="img in images" 
                :key="img.id"
                class="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl overflow-hidden relative group border border-gray-200/50 dark:border-white/10 shadow-sm"
              >
                <img :src="img.cos_url" class="w-full h-full object-cover" />
                <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <a :href="img.cos_url" target="_blank" class="p-1.5 bg-white/20 hover:bg-white/40 rounded-full text-white backdrop-blur-md transition-colors" title="查看">
                    <ImageIcon class="w-4 h-4" />
                  </a>
                  <button @click="deleteImage(img.id)" class="p-1.5 bg-red-500/80 hover:bg-red-600 rounded-full text-white backdrop-blur-md transition-colors" title="删除">
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
              </div>

              <!-- 上传按钮 -->
              <button 
                @click="triggerUpload"
                :disabled="uploading"
                class="w-24 h-24 sm:w-32 sm:h-32 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-600 flex flex-col items-center justify-center hover:bg-gray-50 dark:hover:bg-gray-800/50 hover:border-blue-500 hover:text-blue-500 transition-colors text-gray-400 relative"
              >
                <div v-if="uploading" class="absolute inset-0 bg-white/80 dark:bg-black/60 flex items-center justify-center rounded-xl z-10 backdrop-blur-sm">
                  <div class="animate-spin rounded-full h-5 w-5 border-2 border-gray-400 border-t-blue-500" />
                </div>
                <UploadCloud class="w-6 h-6 mb-1.5" />
                <span class="text-xs font-semibold">上传例图</span>
              </button>
            </div>
          </section>

          <!-- Section 3: 推演结果图 -->
          <section>
            <div class="flex items-center justify-between mb-3">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">推演结果记录 ({{ results.length }})</h4>
            </div>
            
            <div v-if="results.length === 0" class="text-center py-10 bg-gray-100/50 dark:bg-black/30 border border-gray-200/50 dark:border-white/5 rounded-2xl">
              <p class="text-sm text-gray-500 dark:text-gray-400">还没有任何推演结果。</p>
            </div>
            
            <div v-else class="space-y-3">
              <div 
                v-for="res in results" 
                :key="res.id"
                class="p-4 bg-gray-50/50 dark:bg-gray-800/30 rounded-2xl border border-gray-200/50 dark:border-white/5 hover:border-blue-500/30 transition-colors cursor-pointer"
              >
                <div class="flex justify-between items-start">
                  <div>
                    <h5 class="text-sm font-bold text-gray-900 dark:text-gray-100">{{ res.name }}</h5>
                    <p class="text-xs text-gray-500 mt-1">{{ res.notes || '无备注' }}</p>
                  </div>
                  <span class="text-[10px] text-gray-400">{{ new Date(res.created_at).toLocaleDateString() }}</span>
                </div>
              </div>
            </div>
          </section>
        </template>
        
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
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
