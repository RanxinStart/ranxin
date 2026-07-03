<script setup lang="ts">
import { ref, watch } from 'vue'
import { X, UploadCloud, Trash2, Image as ImageIcon } from 'lucide-vue-next'
import { apiClient } from '@/composables/useApi'
import { convertToWebP } from '@/utils/image'

const props = defineProps<{
  show: boolean
  sceneId: string | null
}>()

const emit = defineEmits(['close'])

const images = ref<any[]>([])
const loading = ref(false)
const uploading = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

watch(() => props.show, async (newVal) => {
  if (newVal && props.sceneId) {
    await fetchImages()
  } else {
    images.value = []
  }
})

async function fetchImages() {
  if (!props.sceneId) return
  loading.value = true
  try {
    const res: any = await apiClient.get(`/scenes/${props.sceneId}`)
    images.value = res.images || []
  } catch (e) {
    console.error('Failed to fetch images', e)
  } finally {
    loading.value = false
  }
}

function triggerUpload() {
  fileInput.value?.click()
}

async function handleFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !props.sceneId) return
  
  target.value = '' // Reset
  uploading.value = true

  try {
    // 1. 转换为 WebP
    const { blob, filename } = await convertToWebP(file)

    // 2. Get Presigned URL
    const { upload_url, cos_key, cos_url }: any = await apiClient.post(`/scenes/${props.sceneId}/upload-url`, {
      filename,
      content_type: 'image/webp'
    })

    // 3. Upload to COS directly
    const res = await fetch(upload_url, {
      method: 'PUT',
      body: blob,
      headers: {
        'Content-Type': 'image/webp'
      }
    })
    
    if (!res.ok) {
      throw new Error(`Upload failed with status ${res.status}`)
    }

    // 4. Register image in DB
    await apiClient.post(`/scenes/${props.sceneId}/images`, {
      cos_key,
      cos_url,
      filename,
      caption: null
    })

    // 4. Refresh list
    await fetchImages()
  } catch (e) {
    console.error('Upload failed', e)
    alert('上传失败，请检查控制台或配置。')
  } finally {
    uploading.value = false
  }
}

async function deleteImage(imgId: string) {
  if (!props.sceneId) return
  if (!confirm('确定要删除这张图片吗？')) return
  
  try {
    await apiClient.delete(`/scenes/${props.sceneId}/images/${imgId}`)
    await fetchImages()
  } catch (e) {
    console.error('Delete failed', e)
  }
}
</script>

<template>
  <div v-if="show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
    <div class="moon-dialog w-full max-w-4xl relative animate-slide-up flex flex-col h-[80vh]">
      <!-- 头部 -->
      <div class="flex items-center justify-between p-6 border-b border-white/10 shrink-0">
        <h3 class="font-serif text-xl font-bold text-moon flex items-center gap-3">
          <ImageIcon class="w-5 h-5 text-gold" />
          图片管理
        </h3>
        <button @click="$emit('close')" class="text-moon-mute hover:text-gold transition-colors">
          <X class="w-6 h-6" />
        </button>
      </div>
      
      <!-- 主体区域 -->
      <div class="flex-1 overflow-y-auto p-6 custom-scrollbar relative">
        <input 
          type="file" 
          ref="fileInput" 
          class="hidden" 
          accept="image/*"
          @change="handleFileSelect"
        />

        <div v-if="loading" class="text-center py-20 text-moon-mute">
          加载中...
        </div>
        
        <div v-else-if="images.length === 0" class="text-center py-20 text-moon-mute border-2 border-dashed border-white/10 rounded-xl">
          <ImageIcon class="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p class="mb-4">该场景暂无关联图片</p>
          <button 
            @click="triggerUpload"
            :disabled="uploading"
            class="px-6 py-2 bg-gold/10 text-gold hover:bg-gold hover:text-ink-deep border border-gold transition-all rounded-md font-serif text-sm disabled:opacity-50"
          >
            {{ uploading ? '上传中...' : '上传第一张图片' }}
          </button>
        </div>

        <div v-else class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          <!-- 上传按钮卡片 -->
          <div 
            @click="triggerUpload"
            class="aspect-square rounded-xl border-2 border-dashed border-white/20 flex flex-col items-center justify-center cursor-pointer hover:border-gold hover:text-gold text-moon-mute transition-colors relative"
          >
            <div v-if="uploading" class="absolute inset-0 bg-ink-deep/80 flex items-center justify-center rounded-xl z-10">
              <span class="animate-pulse font-serif text-gold text-sm">上传中...</span>
            </div>
            <UploadCloud class="w-8 h-8 mb-2" />
            <span class="font-serif text-sm">点击上传</span>
          </div>

          <!-- 图片卡片 -->
          <div 
            v-for="img in images" 
            :key="img.id"
            class="aspect-square rounded-xl overflow-hidden relative group border border-white/10"
          >
            <img :src="img.cos_url" class="w-full h-full object-cover" />
            
            <div class="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-4">
              <a :href="img.cos_url" target="_blank" class="p-2 bg-white/10 hover:bg-white/30 rounded-full text-white transition-colors" title="查看大图">
                <ImageIcon class="w-4 h-4" />
              </a>
              <button @click="deleteImage(img.id)" class="p-2 bg-red-500/20 hover:bg-red-500/50 text-red-300 rounded-full transition-colors" title="删除">
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
            <div class="absolute bottom-0 inset-x-0 bg-black/60 p-2 text-xs text-white truncate px-3">
              {{ img.filename }}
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
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.05);
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(212, 175, 55, 0.3);
  border-radius: 3px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(212, 175, 55, 0.6);
}
</style>
