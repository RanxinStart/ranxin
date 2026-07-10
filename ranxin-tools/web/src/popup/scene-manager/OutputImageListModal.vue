<script setup lang="ts">
import { ref, computed } from 'vue'
import { X, Plus, Trash2, UploadCloud, Maximize2 } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods, useFunctionComponent } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useImageUpload } from '@/composables/useImageUpload'
import { extractImagesFromDrop } from '@/composables/useImageDrop'
import { useConfirm } from '@/composables/useConfirm'
import ImagePreview from './ImagePreview.vue'

const props = defineProps<{
  child: any
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
const { uploadImage } = useImageUpload()

const UPLOAD_OPTS = { app: 'ranxin-tools', tool: 'scene-manager' }

// 本地维护输出图片列表（从 child.images 中 filter output 初始化）
const outputImages = ref<any[]>(
  (props.child?.images || []).filter((img: any) => img.image_type === 'output')
)
const changed = ref(false)
const uploading = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const dragOver = ref(false)

const nextSortOrder = computed(() => {
  if (outputImages.value.length === 0) return 0
  return Math.max(...outputImages.value.map((img: any) => img.sort_order || 0)) + 1
})

function openImagePreview(url: string) {
  useFunctionComponent({
    component: ImagePreview,
    props: { url }
  })
}

function handleFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const files = Array.from(target.files || []).filter(f => f.type.startsWith('image/'))
  if (files.length > 0) {
    uploadAndRegister(files)
  }
  target.value = ''
}

async function onDrop(e: DragEvent) {
  e.preventDefault()
  dragOver.value = false
  const files = await extractImagesFromDrop(e)
  if (files.length > 0) {
    await uploadAndRegister(files)
  }
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  dragOver.value = true
}

function onDragLeave() {
  dragOver.value = false
}

/** 上传多张图片并注册为 output */
async function uploadAndRegister(files: File[]) {
  if (!props.child?.id) return
  uploading.value = true
  try {
    const toRegister: any[] = []
    let sortOrder = nextSortOrder.value
    for (const file of files) {
      const uploaded = await uploadImage(file, UPLOAD_OPTS)
      toRegister.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        image_type: 'output',
        sort_order: sortOrder++,
        content_hash: uploaded.content_hash,
      })
    }
    const inserted: any[] = await apiClient.post(
      `/prompt-items/${props.child.id}/images`,
      toRegister
    )
    outputImages.value.push(...inserted)
    changed.value = true
  } catch (e) {
    console.error('Failed to upload output images', e)
    alert('上传失败，请重试')
  } finally {
    uploading.value = false
  }
}

/** 删除单张输出图片 */
async function deleteImage(img: any) {
  if (!props.child?.id || !img?.id) return
  const ok = await useConfirm({
    title: '删除输出图片',
    message: '确定删除这张输出图片吗？此操作不可撤销。',
    confirmText: '删除',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await apiClient.delete(`/prompt-items/${props.child.id}/images/${img.id}`)
    const idx = outputImages.value.findIndex((i: any) => i.id === img.id)
    if (idx >= 0) outputImages.value.splice(idx, 1)
    changed.value = true
  } catch (e) {
    console.error('Failed to delete output image', e)
    alert('删除失败，请重试')
  }
}

function handleClose() {
  confirm({ outputImages: outputImages.value, changed: changed.value })
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="handleClose">
    <div class="w-full max-w-4xl max-h-[85vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
      <!-- 头部 -->
      <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
        <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <span class="text-blue-500">输出图片</span>
          <span class="text-xs font-normal text-gray-400">{{ outputImages.length }} 张</span>
        </h5>
        <button @click="handleClose" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- 主体：网格展示 + 上传 -->
      <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
        <div
          class="grid grid-cols-4 gap-3"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
          @drop="onDrop"
        >
          <!-- 上传入口卡片 -->
          <input type="file" ref="fileInputRef" class="hidden" accept="image/*" multiple @change="handleFileSelect" />
          <button
            @click="fileInputRef?.click()"
            class="aspect-square rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-colors"
            :class="dragOver
              ? 'border-blue-500 text-blue-500 bg-blue-50 dark:bg-blue-500/10'
              : 'border-blue-200 dark:border-blue-500/30 text-blue-400 hover:border-blue-400 hover:text-blue-500'"
          >
            <div v-if="uploading" class="animate-spin rounded-full h-6 w-6 border-2 border-blue-500/30 border-t-blue-500" />
            <template v-else>
              <UploadCloud class="w-6 h-6" />
              <span class="text-[10px]">{{ dragOver ? '松开上传' : '新增输出' }}</span>
            </template>
          </button>

          <!-- 输出图片卡片 -->
          <div
            v-for="img in outputImages"
            :key="img.id"
            class="relative aspect-square rounded-lg overflow-hidden border border-blue-200/50 dark:border-blue-500/30 group"
          >
            <img :src="img.cos_url" class="w-full h-full object-cover" />
            <!-- 查看大图 -->
            <button
              @click="openImagePreview(img.cos_url)"
              class="absolute top-1 left-1 p-1 bg-black/40 hover:bg-black/60 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
              title="查看大图"
            >
              <Maximize2 class="w-3 h-3" />
            </button>
            <!-- 删除 -->
            <button
              @click="deleteImage(img)"
              class="absolute top-1 right-1 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
              title="删除"
            >
              <Trash2 class="w-3 h-3" />
            </button>
          </div>

          <!-- 空状态提示 -->
          <div v-if="outputImages.length === 0 && !uploading" class="col-span-4 flex items-center justify-center py-8 text-sm text-gray-400">
            暂无输出图片，点击上方按钮或拖入图片新增
          </div>
        </div>
      </div>

      <!-- 底部 -->
      <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end">
        <button
          @click="handleClose"
          class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
        >
          完成
        </button>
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
