<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { X, Copy, Check, UploadCloud, Trash2, Image as ImageIcon, Plus, X as XIcon, FileText, Link2, ChevronRight, Layers } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useClipboard } from '@vueuse/core'
import { convertToWebP } from '@/utils/image'

const props = defineProps<{
  scene: any
}>()

const visible = usePopupVisible()
const { close } = usePopupMethods()
const { copy, copied } = useClipboard()
const { copy: copyResultPrompt, copied: copiedPrompt } = useClipboard()

const images = ref<any[]>([])
const results = ref<any[]>([])
const resultDetailsMap = ref<Record<string, any>>({})
const loading = ref(true)

const activeResultId = ref<string | null>(null)

const showCreateResult = ref(false)
const createResultForm = ref({ name: '', prompt: '', notes: '' })
const creatingResult = ref(false)
const createResultFiles = ref<File[]>([])
const createFileInput = ref<HTMLInputElement | null>(null)

const showImagePicker = ref(false)
const pickerImages = ref<any[]>([])
const loadingPicker = ref(false)
const picking = ref(false)

const uploadingResultImage = ref(false)
const resultFileInput = ref<HTMLInputElement | null>(null)

const copiedImgId = ref<string | null>(null)

// ===== 图片预览 =====
const previewImageUrl = ref<string | null>(null)
const previewScale = ref(1)
const previewPosition = ref({ x: 0, y: 0 })
const previewDragging = ref(false)
const previewDragStart = ref({ x: 0, y: 0 })
const previewIsDragOperation = ref(false)
const previewMouseDownPos = ref({ x: 0, y: 0 })
const PREVIEW_MIN_SCALE = 0.25
const PREVIEW_MAX_SCALE = 5
const PREVIEW_SCALE_STEP = 0.25
const PREVIEW_DRAG_THRESHOLD = 5

function openImagePreview(url: string) {
  previewImageUrl.value = url
  previewScale.value = 1
  previewPosition.value = { x: 0, y: 0 }
  previewDragging.value = false
  previewIsDragOperation.value = false
}

function closeImagePreview() {
  previewImageUrl.value = null
}

function handlePreviewWheel(event: WheelEvent) {
  event.preventDefault()
  const delta = event.deltaY > 0 ? -PREVIEW_SCALE_STEP : PREVIEW_SCALE_STEP
  previewScale.value = Math.max(PREVIEW_MIN_SCALE, Math.min(PREVIEW_MAX_SCALE, previewScale.value + delta))
}

function handlePreviewMouseDown(event: MouseEvent) {
  if (event.button !== 0) return
  previewDragging.value = true
  previewIsDragOperation.value = false
  previewDragStart.value = { x: event.clientX - previewPosition.value.x, y: event.clientY - previewPosition.value.y }
  previewMouseDownPos.value = { x: event.clientX, y: event.clientY }
  event.preventDefault()
}

function handlePreviewMouseMove(event: MouseEvent) {
  if (!previewDragging.value) return
  const distance = Math.sqrt(
    Math.pow(event.clientX - previewMouseDownPos.value.x, 2) +
    Math.pow(event.clientY - previewMouseDownPos.value.y, 2)
  )
  if (distance > PREVIEW_DRAG_THRESHOLD) {
    previewIsDragOperation.value = true
  }
  if (previewIsDragOperation.value) {
    previewPosition.value = { x: event.clientX - previewDragStart.value.x, y: event.clientY - previewDragStart.value.y }
  }
}

function handlePreviewMouseUp(event: MouseEvent) {
  if (event.button !== 0) return
  previewDragging.value = false
  if (previewIsDragOperation.value) {
    event.stopPropagation()
  }
}

function handlePreviewClick(event: MouseEvent) {
  if (previewIsDragOperation.value) {
    event.stopPropagation()
    return
  }
  closeImagePreview()
}

function handlePreviewDoubleClick() {
  previewScale.value = 1
  previewPosition.value = { x: 0, y: 0 }
}

function handlePreviewKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') closeImagePreview()
  else if (event.key === '0') handlePreviewDoubleClick()
  else if (event.key === '+' || event.key === '=') previewScale.value = Math.min(PREVIEW_MAX_SCALE, previewScale.value + PREVIEW_SCALE_STEP)
  else if (event.key === '-') previewScale.value = Math.max(PREVIEW_MIN_SCALE, previewScale.value - PREVIEW_SCALE_STEP)
}

onMounted(() => {
  loadPrePrompts()
  fetchData()
  window.addEventListener('mousemove', handlePreviewMouseMove)
  window.addEventListener('mouseup', handlePreviewMouseUp)
  window.addEventListener('keydown', handlePreviewKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('mousemove', handlePreviewMouseMove)
  window.removeEventListener('mouseup', handlePreviewMouseUp)
  window.removeEventListener('keydown', handlePreviewKeyDown)
})

// ===== 场景模板编辑 =====
const editableTemplate = ref(props.scene?.prompt_template || '')
const savingTemplate = ref(false)
const templateSaved = ref(false)

watch(() => props.scene?.prompt_template, (val) => {
  editableTemplate.value = val || ''
}, { immediate: true })

// ===== 前置 Prompt =====
const prePrompts = ref<any[]>([])
const selectedPrePromptId = ref<string | null>(null)
const showPrePromptManager = ref(false)
const showAddPrePrompt = ref(false)
const addPrePromptForm = ref({ title: '', content: '' })
const addingPrePrompt = ref(false)
const deletingPrePromptId = ref<string | null>(null)
const expandedPrePromptIds = ref<Set<string>>(new Set())

const selectedPrePrompt = computed(() => {
  if (!selectedPrePromptId.value) return null
  return prePrompts.value.find(p => p.id === selectedPrePromptId.value) || null
})

async function loadPrePrompts() {
  try {
    prePrompts.value = await apiClient.get('/pre-prompts') as any[] || []
  } catch (e) {
    console.error('Failed to load pre-prompts', e)
    prePrompts.value = []
  }
}

async function addPrePrompt() {
  if (!addPrePromptForm.value.title.trim()) return
  addingPrePrompt.value = true
  try {
    const item: any = await apiClient.post('/pre-prompts', {
      title: addPrePromptForm.value.title,
      content: addPrePromptForm.value.content
    })
    prePrompts.value.push(item)
    addPrePromptForm.value = { title: '', content: '' }
    showAddPrePrompt.value = false
  } catch (e) {
    console.error('Failed to create pre-prompt', e)
    alert('创建失败，请重试')
  } finally {
    addingPrePrompt.value = false
  }
}

async function deletePrePrompt(id: string) {
  deletingPrePromptId.value = id
  try {
    await apiClient.delete(`/pre-prompts/${id}`)
    prePrompts.value = prePrompts.value.filter(p => p.id !== id)
    if (selectedPrePromptId.value === id) selectedPrePromptId.value = null
  } catch (e) {
    console.error('Failed to delete pre-prompt', e)
  } finally {
    deletingPrePromptId.value = null
  }
}

function selectPrePrompt(id: string) {
  selectedPrePromptId.value = id
  showPrePromptManager.value = false
}

function clearPrePrompt() {
  selectedPrePromptId.value = null
}

function toggleExpandPrePrompt(id: string) {
  const next = new Set(expandedPrePromptIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedPrePromptIds.value = next
}

function copyCombinedPrompt() {
  const pre = selectedPrePrompt.value?.content || ''
  const tpl = editableTemplate.value || ''
  const combined = pre && tpl ? `${pre}\n\n${tpl}` : (pre || tpl)
  copy(combined)
}

const activeResult = computed(() => {
  if (!activeResultId.value) return null
  return results.value.find(r => r.id === activeResultId.value) || null
})

const activeResultDetail = computed(() => {
  if (!activeResultId.value) return null
  return resultDetailsMap.value[activeResultId.value] || null
})

const activeResultImages = computed(() => {
  return activeResultDetail.value?.images || []
})

const activeResultPrompt = computed(() => {
  return activeResultDetail.value?.result?.result_meta?.prompt || activeResult.value?.result_meta?.prompt || ''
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
    
    // 并行加载所有结果详情
    resultDetailsMap.value = {}
    if (results.value.length > 0) {
      const details = await Promise.all(
        results.value.map(r =>
          apiClient.get(`/scenes/${props.scene.id}/results/${r.id}`)
            .then((res: any) => ({ id: r.id, detail: res }))
            .catch(() => ({ id: r.id, detail: null }))
        )
      )
      details.forEach(({ id, detail }) => {
        if (detail) resultDetailsMap.value[id] = detail
      })
    }
    
    if (results.value.length > 0 && !activeResultId.value) {
      activeResultId.value = results.value[0].id
    }
  } catch (e) {
    console.error('Failed to fetch scene details', e)
  } finally {
    loading.value = false
  }
}

async function saveTemplate() {
  if (!props.scene?.id) return
  savingTemplate.value = true
  try {
    await apiClient.put(`/scenes/${props.scene.id}`, {
      name: props.scene.name,
      description: props.scene.description,
      prompt_template: editableTemplate.value
    })
    props.scene.prompt_template = editableTemplate.value
    templateSaved.value = true
    setTimeout(() => { templateSaved.value = false }, 2000)
  } catch (e) {
    console.error('Failed to save template', e)
    alert('保存模板失败，请重试')
  } finally {
    savingTemplate.value = false
  }
}

async function applyResultPromptAsTemplate() {
  if (!props.scene?.id || !activeResultPrompt.value) return
  savingTemplate.value = true
  try {
    await apiClient.put(`/scenes/${props.scene.id}`, {
      name: props.scene.name,
      description: props.scene.description,
      prompt_template: activeResultPrompt.value
    })
    props.scene.prompt_template = activeResultPrompt.value
    editableTemplate.value = activeResultPrompt.value
    templateSaved.value = true
    setTimeout(() => { templateSaved.value = false }, 2000)
  } catch (e) {
    console.error('Failed to apply result prompt as template', e)
    alert('应用为场景模板失败，请重试')
  } finally {
    savingTemplate.value = false
  }
}

async function reloadResultDetail(resultId: string) {
  if (!props.scene?.id) return
  try {
    const res: any = await apiClient.get(`/scenes/${props.scene.id}/results/${resultId}`)
    resultDetailsMap.value[resultId] = res
  } catch (e) {
    console.error('Failed to reload result detail', e)
  }
}

function selectResult(resultId: string) {
  activeResultId.value = resultId
}

async function createNewResult() {
  if (!props.scene?.id || !createResultForm.value.name.trim()) return
  creatingResult.value = true
  try {
    const newResult: any = await apiClient.post(`/scenes/${props.scene.id}/results`, {
      name: createResultForm.value.name,
      notes: createResultForm.value.notes,
      prompt: createResultForm.value.prompt,
      result_meta: {}
    })
    const newResultId = newResult?.id
    const files = [...createResultFiles.value]
    
    createResultForm.value = { name: '', prompt: '', notes: '' }
    createResultFiles.value = []
    showCreateResult.value = false
    
    // 创建成功后上传选好的图片
    if (newResultId && files.length > 0) {
      for (const file of files) {
        try {
          const { blob, filename } = await convertToWebP(file)
          const { upload_url, cos_key, cos_url }: any = await apiClient.post(
            `/scenes/${props.scene.id}/results/${newResultId}/upload-url`,
            { filename, content_type: 'image/webp' }
          )
          const res = await fetch(upload_url, {
            method: 'PUT',
            body: blob,
            headers: { 'Content-Type': 'image/webp' }
          })
          if (!res.ok) throw new Error(`Upload failed: ${res.status}`)
          await apiClient.post(`/scenes/${props.scene.id}/results/${newResultId}/images`, {
            cos_key, cos_url, filename, caption: null
          })
        } catch (e) {
          console.error(`Failed to upload ${file.name}`, e)
        }
      }
    }
    
    await fetchData()
    if (newResultId) {
      activeResultId.value = newResultId
    }
  } catch (e) {
    console.error('Failed to create result', e)
    alert('创建失败，请重试')
  } finally {
    creatingResult.value = false
  }
}

function handleCreateFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const files = Array.from(target.files || [])
  if (files.length === 0) return
  createResultFiles.value.push(...files)
  target.value = ''
}

// 创建本地文件预览 URL（Vue 模板不能直接访问全局 URL，需在 script 中暴露）
function createObjectURL(file: File): string {
  return URL.createObjectURL(file)
}

function removeCreateFile(index: number) {
  createResultFiles.value.splice(index, 1)
}

function openCreateResult() {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  createResultForm.value = {
    name: `${props.scene?.name || '场景'}-${ts}`,
    prompt: props.scene?.prompt_template || '',
    notes: ''
  }
  createResultFiles.value = []
  showCreateResult.value = true
}

// ===== 参考例图：从推演结果选取 =====
async function openImagePicker() {
  if (results.value.length === 0) return
  showImagePicker.value = true
  loadingPicker.value = true
  try {
    const allImages: any[] = []
    for (const res of results.value) {
      const detail = resultDetailsMap.value[res.id]
      if (detail?.images) {
        const imgs = detail.images.map((img: any) => ({ ...img, result_name: res.name }))
        allImages.push(...imgs)
      }
    }
    pickerImages.value = allImages
  } catch (e) {
    console.error('Failed to load picker images', e)
  } finally {
    loadingPicker.value = false
  }
}

async function pickAsReference(img: any) {
  if (!props.scene?.id) return
  picking.value = true
  try {
    await apiClient.post(`/scenes/${props.scene.id}/images`, {
      cos_key: img.cos_key,
      cos_url: img.cos_url,
      filename: img.filename,
      caption: `来自: ${img.result_name || ''}`
    })
    showImagePicker.value = false
    await fetchData()
  } catch (e) {
    console.error('Failed to set reference image', e)
    alert('选取失败，请重试')
  } finally {
    picking.value = false
  }
}

async function deleteImage(imgId: string) {
  if (!props.scene?.id) return
  if (!confirm('确定移除此参考例图吗？')) return
  try {
    await apiClient.delete(`/scenes/${props.scene.id}/images/${imgId}`)
    await fetchData()
  } catch (e) {
    console.error('Delete failed', e)
  }
}

// ===== 推演结果图片上传 =====
function triggerResultUpload() {
  resultFileInput.value?.click()
}

async function handleResultFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file || !props.scene?.id || !activeResultId.value) return
  
  target.value = ''
  uploadingResultImage.value = true

  try {
    const { blob, filename } = await convertToWebP(file)
    const { upload_url, cos_key, cos_url }: any = await apiClient.post(
      `/scenes/${props.scene.id}/results/${activeResultId.value}/upload-url`,
      { filename, content_type: 'image/webp' }
    )

    const res = await fetch(upload_url, {
      method: 'PUT',
      body: blob,
      headers: { 'Content-Type': 'image/webp' }
    })
    
    if (!res.ok) throw new Error(`Upload failed with status ${res.status}`)

    await apiClient.post(`/scenes/${props.scene.id}/results/${activeResultId.value}/images`, {
      cos_key, cos_url, filename, caption: null
    })

    await reloadResultDetail(activeResultId.value)
  } catch (e) {
    console.error('Upload failed', e)
    alert('上传失败，请重试')
  } finally {
    uploadingResultImage.value = false
  }
}

async function deleteResultImage(imgId: string) {
  if (!props.scene?.id || !activeResultId.value) return
  if (!confirm('确定删除这张图片吗？')) return
  try {
    await apiClient.delete(`/scenes/${props.scene.id}/images/${imgId}`)
    await reloadResultDetail(activeResultId.value)
  } catch (e) {
    console.error('Delete failed', e)
  }
}

// ===== 复制图片URL =====
async function copyImageUrl(url: string, imgId: string) {
  try {
    await navigator.clipboard.writeText(url)
    copiedImgId.value = imgId
    setTimeout(() => { copiedImgId.value = null }, 2000)
  } catch (e) {
    console.error('Copy failed', e)
  }
}

function getResultThumb(resultId: string): string | null {
  const detail = resultDetailsMap.value[resultId]
  return detail?.images?.[0]?.cos_url || null
}

function getResultImageCount(resultId: string): number {
  const detail = resultDetailsMap.value[resultId]
  return detail?.images?.length || 0
}

function getResultHasPrompt(resultId: string): boolean {
  const detail = resultDetailsMap.value[resultId]
  return !!detail?.result?.result_meta?.prompt
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-[100] flex items-start justify-center pt-20 pb-6 px-4 bg-black/40 backdrop-blur-md animate-fade-in">
    <div class="w-full max-w-[90rem] relative animate-slide-up flex flex-col h-[calc(100vh-6.5rem)] bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-3xl rounded-[2rem] shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
      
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
      
      <div v-if="loading" class="flex-1 flex items-center justify-center">
        <div class="animate-spin rounded-full h-10 w-10 border-3 border-gray-300 border-t-blue-500" />
      </div>

      <div v-else class="flex-1 flex overflow-hidden">
        
        <!-- ===== 左栏 ===== -->
        <div class="w-[500px] shrink-0 border-r border-gray-200/50 dark:border-white/10 p-6 bg-gray-50/50 dark:bg-black/20 flex flex-col min-h-0">
          
          <section class="flex-1 flex flex-col min-h-0 mb-3">
            <div class="flex items-center justify-between mb-3 shrink-0">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">Prompt 模板</h4>
              <div class="flex items-center gap-2">
                <button
                  @click="saveTemplate"
                  :disabled="savingTemplate"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-green-500/10 text-green-600 dark:text-green-400 hover:bg-green-500/20 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Check v-if="templateSaved" class="w-3.5 h-3.5" />
                  <div v-else-if="savingTemplate" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-green-600/30 border-t-green-600 dark:border-green-400/30 dark:border-t-green-400" />
                  {{ templateSaved ? '已保存' : '保存模板' }}
                </button>
                <button
                  @click="copyCombinedPrompt()"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                >
                  <Check v-if="copied" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copied ? '已复制' : '复制组合 Prompt' }}
                </button>
              </div>
            </div>
            <div class="bg-gray-100/80 dark:bg-black/40 border border-gray-200/50 dark:border-white/5 rounded-xl p-4 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
              <textarea
                v-model="editableTemplate"
                placeholder="输入场景 Prompt 模板..."
                class="w-full h-full min-h-0 px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-none font-mono leading-relaxed"
              ></textarea>
            </div>
          </section>

          <!-- 前置 Prompt 选择条 -->
          <section class="shrink-0 mb-4">
            <button
              @click="showPrePromptManager = true"
              class="w-full flex items-center gap-2.5 px-4 py-2.5 bg-white dark:bg-[#2c2c2e] border border-gray-200/50 dark:border-white/10 hover:border-blue-400 dark:hover:border-blue-500/50 rounded-xl transition-colors group"
            >
              <Layers class="w-4 h-4 text-gray-400 group-hover:text-blue-500 transition-colors shrink-0" />
              <div class="flex-1 text-left min-w-0">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">前置 Prompt</div>
                <div class="text-sm font-medium truncate" :class="selectedPrePrompt ? 'text-gray-800 dark:text-gray-100' : 'text-gray-400'">
                  {{ selectedPrePrompt?.title || '点击选择前置 Prompt' }}
                </div>
              </div>
              <button
                v-if="selectedPrePrompt"
                @click.stop="clearPrePrompt"
                class="p-1 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-full text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors shrink-0"
              >
                <X class="w-3.5 h-3.5" />
              </button>
              <ChevronRight class="w-4 h-4 text-gray-400 group-hover:text-blue-500 transition-colors shrink-0" />
            </button>
          </section>

          <section class="shrink-0">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">参考例图 ({{ images.length }})</h4>
              <button
                @click="openImagePicker"
                :disabled="results.length === 0"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                :title="results.length === 0 ? '请先创建推演结果' : '从推演结果中选取'"
              >
                <Plus class="w-3.5 h-3.5" />
                选取例图
              </button>
            </div>
            
            <div class="w-full h-60 rounded-xl border border-gray-200/50 dark:border-white/10 bg-gray-100/50 dark:bg-black/30 p-3 overflow-y-auto custom-scrollbar">
              <div v-if="images.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400 gap-2">
                <ImageIcon class="w-10 h-10 opacity-30" />
                <p class="text-xs">{{ results.length === 0 ? '创建推演结果后可从中选取代表例图' : '点击「选取例图」从推演结果中选择' }}</p>
              </div>
              <div v-else class="grid grid-cols-4 gap-2 content-start">
                <div 
                  v-for="img in images" 
                  :key="img.id"
                  class="aspect-square rounded-lg overflow-hidden relative group border border-gray-200/50 dark:border-white/10 shadow-sm cursor-pointer"
                  @click="openImagePreview(img.cos_url)"
                >
                  <img :src="img.cos_url" class="w-full h-full object-cover" />
                  <div class="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1">
                    <button @click.stop="openImagePreview(img.cos_url)" class="p-1 bg-white/20 hover:bg-white/40 rounded-full text-white backdrop-blur-md transition-colors" title="查看">
                      <ImageIcon class="w-3.5 h-3.5" />
                    </button>
                    <button @click.stop="deleteImage(img.id)" class="p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white backdrop-blur-md transition-colors" title="移除">
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

        </div>

        <!-- ===== 右栏 ===== -->
        <div class="flex-1 flex flex-col overflow-hidden">
          
          <!-- 相册条 -->
          <div class="px-6 py-4 border-b border-gray-200/50 dark:border-white/10 bg-white/30 dark:bg-black/20 shrink-0">
            <div class="flex items-center justify-between mb-3">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">推演结果 ({{ results.length }})</h4>
              <button
                @click="openCreateResult"
                class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg text-xs font-semibold transition-colors"
              >
                <Plus class="w-4 h-4" />
                新建结果
              </button>
            </div>
            
            <!-- 横向滚动的相册卡片 -->
            <div v-if="results.length > 0" class="flex gap-3 overflow-x-auto custom-scrollbar pb-1">
              <button
                v-for="res in results"
                :key="res.id"
                @click="selectResult(res.id)"
                class="shrink-0 w-40 rounded-xl overflow-hidden border-2 transition-all"
                :class="activeResultId === res.id 
                  ? 'border-blue-500 ring-2 ring-blue-500/20' 
                  : 'border-gray-200/50 dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20'"
              >
                <!-- 缩略图区 -->
                <div class="aspect-video bg-gray-100 dark:bg-black/40 relative overflow-hidden">
                  <img v-if="getResultThumb(res.id)" :src="getResultThumb(res.id)" class="w-full h-full object-cover" />
                  <div v-else class="w-full h-full flex items-center justify-center">
                    <FileText v-if="getResultHasPrompt(res.id)" class="w-6 h-6 text-gray-300 dark:text-gray-600" />
                    <ImageIcon v-else class="w-6 h-6 text-gray-300 dark:text-gray-600" />
                  </div>
                  <!-- 图片数量角标 -->
                  <div v-if="getResultImageCount(res.id) > 0" class="absolute top-1.5 right-1.5 px-1.5 py-0.5 bg-black/60 text-white text-[10px] font-bold rounded-full backdrop-blur-sm">
                    {{ getResultImageCount(res.id) }} 图
                  </div>
                </div>
                <!-- 名称 -->
                <div class="px-2.5 py-2 bg-white dark:bg-[#2c2c2e]">
                  <div class="text-xs font-semibold text-gray-800 dark:text-gray-100 truncate text-left">{{ res.name }}</div>
                  <div class="text-[10px] text-gray-400 mt-0.5 text-left">{{ new Date(res.created_at).toLocaleDateString() }}</div>
                </div>
              </button>
            </div>
          </div>

          <!-- 详情区 -->
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            
            <!-- 创建表单 -->
            <div v-if="showCreateResult" class="max-w-2xl mx-auto">
              <div class="p-6 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/50 dark:border-blue-500/30 rounded-xl animate-slide-up">
                <div class="flex items-center justify-between mb-5">
                  <h5 class="font-bold text-gray-800 dark:text-gray-100 text-base">新建推演结果</h5>
                  <button @click="showCreateResult = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
                    <XIcon class="w-5 h-5" />
                  </button>
                </div>
                <div class="space-y-4">
                  <div>
                    <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">结果名称</label>
                    <input v-model="createResultForm.name" type="text" placeholder="例如：V1 设定推演" class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors" />
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">生成图片（可选）</label>
                    <input type="file" ref="createFileInput" class="hidden" accept="image/*" multiple @change="handleCreateFileSelect" />
                    <div v-if="createResultFiles.length === 0" @click="createFileInput?.click()" class="cursor-pointer border-2 border-dashed border-gray-200 dark:border-white/10 rounded-lg py-6 flex flex-col items-center justify-center text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors">
                      <UploadCloud class="w-7 h-7 mb-1.5" />
                      <p class="text-xs">点击选择图片（可多选）</p>
                    </div>
                    <div v-else class="grid grid-cols-4 gap-2">
                      <div v-for="(file, idx) in createResultFiles" :key="idx" class="aspect-square rounded-lg overflow-hidden relative group border border-gray-200/50 dark:border-white/10">
                        <img :src="createObjectURL(file)" class="w-full h-full object-cover" />
                        <button @click.stop="removeCreateFile(idx)" class="absolute top-1 right-1 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <Trash2 class="w-3 h-3" />
                        </button>
                      </div>
                      <button @click="createFileInput?.click()" class="aspect-square rounded-lg border-2 border-dashed border-gray-200 dark:border-white/10 flex items-center justify-center text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors">
                        <Plus class="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">本次使用 Prompt</label>
                    <textarea v-model="createResultForm.prompt" rows="6" placeholder="输入本次使用的 prompt..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"></textarea>
                  </div>
                  <div>
                    <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">备注说明（可选）</label>
                    <input v-model="createResultForm.notes" type="text" placeholder="简要描述本次推演的特点或版本" class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors" />
                  </div>
                  <div class="flex justify-end gap-2 pt-2">
                    <button @click="showCreateResult = false" class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors">取消</button>
                    <button @click="createNewResult" :disabled="creatingResult || !createResultForm.name.trim()" class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5">
                      <div v-if="creatingResult" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
                      创建结果
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 空状态 -->
            <div v-else-if="results.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400">
              <ImageIcon class="w-16 h-16 mb-4 opacity-30" />
              <p class="text-sm mb-3">还没有任何推演结果</p>
              <button @click="openCreateResult" class="flex items-center gap-1.5 px-4 py-2 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg text-sm font-semibold transition-colors">
                <Plus class="w-4 h-4" />
                创建第一个结果
              </button>
            </div>

            <!-- 选中结果详情 -->
            <div v-else-if="activeResult" class="space-y-6 max-w-5xl">
              
              <!-- 本次使用的 Prompt -->
              <section class="p-5 bg-gray-50 dark:bg-black/30 border border-gray-200/50 dark:border-white/10 rounded-xl">
                <div class="flex items-center justify-between mb-3">
                  <div class="flex items-center gap-2">
                    <FileText class="w-4 h-4 text-blue-500" />
                    <h5 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">本次使用的 Prompt</h5>
                  </div>
                  <div v-if="activeResultPrompt" class="flex items-center gap-2">
                    <button @click="applyResultPromptAsTemplate" :disabled="savingTemplate" class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-green-500/10 text-green-600 dark:text-green-400 hover:bg-green-500/20 rounded-lg transition-colors disabled:opacity-50">
                      <div v-if="savingTemplate" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-green-600/30 border-t-green-600 dark:border-green-400/30 dark:border-t-green-400" />
                      <Check v-else-if="templateSaved" class="w-3.5 h-3.5" />
                      <span v-else>应用为场景模板</span>
                    </button>
                    <button @click="copyResultPrompt(activeResultPrompt)" class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors">
                      <Check v-if="copiedPrompt" class="w-3.5 h-3.5" />
                      <Copy v-else class="w-3.5 h-3.5" />
                      {{ copiedPrompt ? '已复制' : '复制本次 Prompt' }}
                    </button>
                  </div>
                </div>
                <pre v-if="activeResultPrompt" class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed">{{ activeResultPrompt }}</pre>
                <p v-else class="text-sm text-gray-400 italic">未记录本次 Prompt</p>
              </section>

              <!-- 备注 -->
              <section v-if="activeResult?.notes" class="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                <span class="font-semibold">备注：</span>
                <span>{{ activeResult.notes }}</span>
              </section>

              <!-- 图片相册 -->
              <section>
                <input type="file" ref="resultFileInput" class="hidden" accept="image/*" @change="handleResultFileSelect" />
                
                <div class="flex items-center justify-between mb-3">
                  <div class="flex items-center gap-2">
                    <ImageIcon class="w-4 h-4 text-blue-500" />
                    <h5 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider">生成图片 ({{ activeResultImages.length }})</h5>
                  </div>
                  <button @click="triggerResultUpload" :disabled="uploadingResultImage" class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors disabled:opacity-50">
                    <UploadCloud class="w-3.5 h-3.5" />
                    上传图片
                  </button>
                </div>

                <div v-if="activeResultImages.length === 0" class="py-12 flex flex-col items-center justify-center text-gray-400 border-2 border-dashed border-gray-200 dark:border-white/10 rounded-xl">
                  <ImageIcon class="w-10 h-10 mb-2 opacity-30" />
                  <p class="text-xs">本次推演还没有生成图片</p>
                  <p class="text-xs mt-1">点击上方「上传图片」添加</p>
                </div>

                <div v-else class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  <div v-for="img in activeResultImages" :key="img.id" class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 relative group shadow-sm cursor-pointer" @click="openImagePreview(img.cos_url)">
                    <img :src="img.cos_url" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                    <!-- hover 操作栏 -->
                    <div class="absolute inset-0 bg-black/0 group-hover:bg-black/50 transition-colors flex items-center justify-center gap-2">
                      <button @click.stop="openImagePreview(img.cos_url)" class="p-2 bg-white/20 hover:bg-white/40 rounded-full text-white backdrop-blur-md transition-colors opacity-0 group-hover:opacity-100" title="查看大图">
                        <ImageIcon class="w-4 h-4" />
                      </button>
                      <button @click="copyImageUrl(img.cos_url, img.id)" class="p-2 bg-white/20 hover:bg-white/40 rounded-full text-white backdrop-blur-md transition-colors opacity-0 group-hover:opacity-100" :title="copiedImgId === img.id ? '已复制' : '复制图片链接'">
                        <Check v-if="copiedImgId === img.id" class="w-4 h-4" />
                        <Link2 v-else class="w-4 h-4" />
                      </button>
                      <button @click="deleteResultImage(img.id)" class="p-2 bg-red-500/80 hover:bg-red-600 rounded-full text-white backdrop-blur-md transition-colors opacity-0 group-hover:opacity-100" title="删除">
                        <Trash2 class="w-4 h-4" />
                      </button>
                    </div>
                    <!-- 复制成功提示 -->
                    <div v-if="copiedImgId === img.id" class="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-1 bg-green-500 text-white text-[10px] font-semibold rounded-full shadow-lg">
                      链接已复制
                    </div>
                  </div>
                </div>
              </section>

            </div>

          </div>
        </div>

      </div>

      <!-- ===== 图片选择器浮层 ===== -->
      <div v-if="showImagePicker" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="showImagePicker = false">
        <div class="w-full max-w-4xl max-h-[80vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
            <h5 class="font-bold text-gray-800 dark:text-gray-100">从推演结果中选取参考例图</h5>
            <button @click="showImagePicker = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            <div v-if="loadingPicker" class="h-full flex items-center justify-center">
              <div class="animate-spin rounded-full h-8 w-8 border-2 border-gray-300 border-t-blue-500" />
            </div>
            <div v-else-if="pickerImages.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400">
              <ImageIcon class="w-12 h-12 mb-3 opacity-30" />
              <p class="text-sm">推演结果中还没有图片</p>
              <p class="text-xs mt-1">先在推演结果中上传图片后再来选取</p>
            </div>
            <div v-else class="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
              <button v-for="img in pickerImages" :key="img.id" @click="pickAsReference(img)" :disabled="picking" class="aspect-square rounded-xl overflow-hidden border-2 border-gray-200 dark:border-white/10 hover:border-blue-500 transition-all group relative shadow-sm">
                <img :src="img.cos_url" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                <div class="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors flex flex-col items-center justify-center gap-1">
                  <span class="text-white text-xs opacity-0 group-hover:opacity-100 transition-opacity font-medium">选为例图</span>
                  <span class="text-white/70 text-[10px] opacity-0 group-hover:opacity-100 transition-opacity truncate max-w-[80%]">{{ img.result_name }}</span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ===== 前置 Prompt 管理弹框 ===== -->
      <div v-if="showPrePromptManager" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="showPrePromptManager = false">
        <div class="w-full max-w-2xl max-h-[80vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
            <h5 class="font-bold text-gray-800 dark:text-gray-100">前置 Prompt 管理</h5>
            <button @click="showPrePromptManager = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            <!-- 新增表单 -->
            <div v-if="showAddPrePrompt" class="mb-4 p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/50 dark:border-blue-500/30 rounded-xl">
              <div class="flex items-center justify-between mb-3">
                <span class="text-sm font-bold text-gray-700 dark:text-gray-200">新增前置 Prompt</span>
                <button @click="showAddPrePrompt = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                  <XIcon class="w-4 h-4" />
                </button>
              </div>
              <div class="space-y-3">
                <input v-model="addPrePromptForm.title" type="text" placeholder="标题（如：通用系统提示词）" class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors" />
                <textarea v-model="addPrePromptForm.content" rows="5" placeholder="前置 Prompt 内容..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"></textarea>
                <div class="flex justify-end gap-2">
                  <button @click="showAddPrePrompt = false" class="px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">取消</button>
                  <button @click="addPrePrompt" :disabled="!addPrePromptForm.title.trim() || addingPrePrompt" class="px-4 py-1.5 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5">
                    <div v-if="addingPrePrompt" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
                    添加
                  </button>
                </div>
              </div>
            </div>

            <!-- 列表 -->
            <div v-if="prePrompts.length === 0 && !showAddPrePrompt" class="h-40 flex flex-col items-center justify-center text-gray-400">
              <Layers class="w-10 h-10 mb-2 opacity-30" />
              <p class="text-sm mb-3">还没有前置 Prompt</p>
            </div>

            <div v-else class="space-y-2">
              <div
                v-for="item in prePrompts"
                :key="item.id"
                class="rounded-xl border transition-all cursor-pointer group"
                :class="selectedPrePromptId === item.id
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10'
                  : 'border-gray-200/50 dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20 bg-white dark:bg-[#2c2c2e]'"
                @click="selectPrePrompt(item.id)"
              >
                <div class="flex items-center gap-3 p-3">
                  <div class="flex-1 min-w-0">
                    <div class="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate">{{ item.title }}</div>
                    <div class="text-xs text-gray-400 truncate mt-0.5">{{ item.content.slice(0, 80) || '空内容' }}{{ item.content.length > 80 ? '...' : '' }}</div>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button @click.stop="toggleExpandPrePrompt(item.id)" class="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg text-gray-400 transition-colors" title="展开/收起">
                      <ChevronRight class="w-4 h-4 transition-transform" :class="expandedPrePromptIds.has(item.id) ? 'rotate-90' : ''" />
                    </button>
                    <Check v-if="selectedPrePromptId === item.id" class="w-4 h-4 text-blue-500" />
                    <button @click.stop="deletePrePrompt(item.id)" :disabled="deletingPrePromptId === item.id" class="p-1.5 hover:bg-red-500/10 hover:text-red-500 rounded-lg text-gray-400 transition-colors disabled:opacity-50">
                      <div v-if="deletingPrePromptId === item.id" class="animate-spin rounded-full h-4 w-4 border-2 border-gray-300 border-t-gray-500" />
                      <Trash2 v-else class="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div v-if="expandedPrePromptIds.has(item.id)" class="px-3 pb-3">
                  <pre class="text-xs text-gray-600 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed bg-gray-100/50 dark:bg-black/30 rounded-lg p-3">{{ item.content || '空内容' }}</pre>
                </div>
              </div>
            </div>
          </div>
          <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-between items-center">
            <button
              v-if="selectedPrePrompt"
              @click="clearPrePrompt(); showPrePromptManager = false"
              class="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
            >
              不使用前置 Prompt
            </button>
            <span v-else></span>
            <button @click="showAddPrePrompt = !showAddPrePrompt" class="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors">
              <Plus class="w-4 h-4" />
              新增
            </button>
          </div>
        </div>
      </div>

      <!-- ===== 图片预览浮层 ===== -->
      <div
        v-if="previewImageUrl"
        class="fixed inset-0 z-[200] bg-black/85 backdrop-blur-sm flex items-center justify-center overflow-hidden"
        @wheel="handlePreviewWheel"
        @mousedown="handlePreviewMouseDown"
        @click="handlePreviewClick"
      >
        <button
          @click.stop="closeImagePreview"
          class="absolute top-5 right-5 p-2 bg-white/10 hover:bg-white/20 rounded-full text-white backdrop-blur-md transition-colors z-10"
        >
          <X class="w-5 h-5" />
        </button>
        <div
          class="select-none transition-transform duration-150 ease-out"
          :class="{ 'transition-none': previewDragging && previewIsDragOperation }"
          :style="{
            transform: `translate(${previewPosition.x}px, ${previewPosition.y}px) scale(${previewScale})`,
            cursor: previewDragging && previewIsDragOperation ? 'grabbing' : 'grab'
          }"
          @dblclick="handlePreviewDoubleClick"
        >
          <img :src="previewImageUrl" alt="预览图片" class="max-w-[80vw] max-h-[80vh] object-contain block pointer-events-none" />
        </div>
        <div class="absolute bottom-5 left-1/2 -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded-lg text-sm pointer-events-none backdrop-blur-sm">
          <span>{{ Math.round(previewScale * 100) }}%</span>
        </div>
        <div class="absolute top-5 left-1/2 -translate-x-1/2 bg-black/60 text-gray-300 px-3 py-1.5 rounded-lg text-xs pointer-events-none backdrop-blur-sm">
          <span>滚轮缩放 | 双击还原 | ESC 关闭</span>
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
