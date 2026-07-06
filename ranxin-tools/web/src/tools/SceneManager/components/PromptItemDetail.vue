<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed } from 'vue'
import {
  X, Copy, Check, UploadCloud, Trash2, Image as ImageIcon, Plus,
  FileText, Layers, ChevronRight, ChevronDown, Sparkles,
  ThumbsUp, ThumbsDown, Meh, ClipboardCopy, Maximize2
} from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useClipboard } from '@vueuse/core'
import { convertToWebP } from '@/utils/image'

const props = defineProps<{
  item: any
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
const { copy, copied } = useClipboard()

// ===== 详情数据 =====
const promptItem = ref<any>(null)
const loading = ref(true)
const saving = ref(false)
const saved = ref(false)

// ===== 前置 Prompt =====
const prePrompts = ref<any[]>([])
const selectedPrePromptId = ref<string | null>(null)
const showPrePromptManager = ref(false)
const showAddPrePrompt = ref(false)
const addPrePromptForm = ref({ title: '', content: '' })
const addingPrePrompt = ref(false)
const deletingPrePromptId = ref<string | null>(null)
const expandedPrePromptIds = ref<Set<string>>(new Set())

// ===== 当前 Prompt 编辑 =====
const editableCurrentPrompt = ref('')
const effectRating = ref<number | null>(null)

// ===== 子结果列表 =====
const children = ref<any[]>([])
const expandedChildIds = ref<Set<string>>(new Set())

// ===== 当前 Item 图片展示 =====
const showCurrentImages = ref(false)

// ===== 子结果详情弹窗 =====
const selectedChild = ref<any | null>(null)

// ===== 图片预览 =====
const previewImageUrl = ref<string | null>(null)
const previewScale = ref(1)
const previewPosition = ref({ x: 0, y: 0 })
const previewDragging = ref(false)
const previewIsDragOperation = ref(false)
const previewDragStart = ref({ x: 0, y: 0 })
const previewMouseDownPos = ref({ x: 0, y: 0 })
const PREVIEW_MIN_SCALE = 0.25
const PREVIEW_MAX_SCALE = 5
const PREVIEW_SCALE_STEP = 0.25
const PREVIEW_DRAG_THRESHOLD = 5

// ===== 新建结果弹窗 =====
const showResultModal = ref(false)
const resultForm = ref({
  current_prompt: '',
  notes: '',
  effect_rating: null as number | null,
})
const inputImageFile = ref<File | null>(null)
const inputImageUrl = ref('')
const outputImageFiles = ref<{ file: File; url: string }[]>([])
const inputImageFileRef = ref<HTMLInputElement | null>(null)
const outputImageFileRef = ref<HTMLInputElement | null>(null)
const creatingResult = ref(false)

const selectedPrePrompt = computed(() => {
  if (!selectedPrePromptId.value) return null
  return prePrompts.value.find(p => p.id === selectedPrePromptId.value) || null
})

const effectivePrompt = computed(() => {
  const pre = selectedPrePrompt.value?.content || ''
  const cur = editableCurrentPrompt.value || ''
  return pre && cur ? `${pre}\n\n${cur}` : (pre || cur)
})

onMounted(async () => {
  await loadPrePrompts()
  await fetchItem()
  window.addEventListener('mousemove', handlePreviewMouseMove)
  window.addEventListener('mouseup', handlePreviewMouseUp)
  window.addEventListener('keydown', handlePreviewKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('mousemove', handlePreviewMouseMove)
  window.removeEventListener('mouseup', handlePreviewMouseUp)
  window.removeEventListener('keydown', handlePreviewKeyDown)
})

function initFromProps() {
  editableCurrentPrompt.value = promptItem.value?.current_prompt || props.item?.current_prompt || ''
  selectedPrePromptId.value = promptItem.value?.pre_prompt_id || props.item?.pre_prompt_id || null
  effectRating.value = promptItem.value?.effect_rating ?? props.item?.effect_rating ?? null
}

async function loadPrePrompts() {
  try {
    prePrompts.value = await apiClient.get('/pre-prompts') as any[] || []
  } catch (e) {
    console.error('Failed to load pre-prompts', e)
    prePrompts.value = []
  }
}

async function fetchItem() {
  if (!props.item?.id) return
  loading.value = true
  try {
    promptItem.value = await apiClient.get(`/prompt-items/${props.item.id}`)
    initFromProps()
    children.value = promptItem.value?.children || []
  } catch (e) {
    console.error('Failed to fetch prompt item', e)
  } finally {
    loading.value = false
  }
}

// ===== 保存当前 Prompt =====
async function saveCurrentPrompt() {
  if (!props.item?.id) return
  saving.value = true
  try {
    await apiClient.put(`/prompt-items/${props.item.id}`, {
      current_prompt: editableCurrentPrompt.value,
    })
    saved.value = true
    setTimeout(() => { saved.value = false }, 2000)
  } catch (e) {
    console.error('Failed to save prompt item', e)
    alert('保存失败，请重试')
  } finally {
    saving.value = false
  }
}

async function saveEffectRating() {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}`, {
      effect_rating: effectRating.value,
    })
  } catch (e) {
    console.error('Failed to save rating', e)
  }
}

async function savePrePromptSelection() {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}`, {
      pre_prompt_id: selectedPrePromptId.value,
    })
  } catch (e) {
    console.error('Failed to save pre-prompt selection', e)
  }
}

// ===== Fork 当前 Item（不传 body，后端用 item 自身的 current_prompt） =====
async function forkCurrentItem() {
  if (!props.item?.id) return
  try {
    const newItem = await apiClient.post(`/prompt-items/${props.item.id}/fork`, {})
    confirm({ refresh: true, openItem: newItem })
  } catch (e) {
    console.error('Failed to fork prompt item', e)
    alert('复制失败，请重试')
  }
}

function copyEffectivePrompt() {
  copy(effectivePrompt.value)
}

// ===== 前置 Prompt 管理 =====
async function addPrePrompt() {
  if (!addPrePromptForm.value.title.trim()) return
  addingPrePrompt.value = true
  try {
    const item: any = await apiClient.post('/pre-prompts', {
      title: addPrePromptForm.value.title,
      content: addPrePromptForm.value.content
    })
    prePrompts.value.push(item)
    selectedPrePromptId.value = item.id
    addPrePromptForm.value = { title: '', content: '' }
    showAddPrePrompt.value = false
    showPrePromptManager.value = false
    await savePrePromptSelection()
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
    if (selectedPrePromptId.value === id) {
      selectedPrePromptId.value = null
      await savePrePromptSelection()
    }
  } catch (e) {
    console.error('Failed to delete pre-prompt', e)
  } finally {
    deletingPrePromptId.value = null
  }
}

function selectPrePrompt(id: string) {
  selectedPrePromptId.value = id
  showPrePromptManager.value = false
  savePrePromptSelection()
}

function clearPrePrompt() {
  selectedPrePromptId.value = null
  showPrePromptManager.value = false
  savePrePromptSelection()
}

function toggleExpandPrePrompt(id: string) {
  const next = new Set(expandedPrePromptIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedPrePromptIds.value = next
}

// ===== 效果评分按钮样式 =====
function ratingButtonClass(rating: number | null | undefined, target: number): string {
  const base = 'flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors border'
  const activeMap: Record<number, string> = {
    3: 'bg-green-500/20 text-green-600 dark:text-green-400 border-green-500/30',
    2: 'bg-yellow-500/20 text-yellow-600 dark:text-yellow-400 border-yellow-500/30',
    1: 'bg-red-500/20 text-red-600 dark:text-red-400 border-red-500/30',
  }
  const inactive = 'bg-gray-100 dark:bg-white/5 text-gray-500 dark:text-gray-400 border-transparent hover:bg-gray-200 dark:hover:bg-white/10'
  return rating === target ? `${base} ${activeMap[target]}` : `${base} ${inactive}`
}

// ===== 图片上传（指定 itemId） =====
async function uploadImageForItem(file: File, itemId: string): Promise<{ cos_key: string; cos_url: string; filename: string }> {
  const { blob, filename } = await convertToWebP(file)
  const { upload_url, cos_key, cos_url }: any = await apiClient.post(`/prompt-items/${itemId}/upload-url`, {
    filename,
    content_type: 'image/webp'
  })
  const res = await fetch(upload_url, {
    method: 'PUT',
    body: blob,
    headers: { 'Content-Type': 'image/webp' }
  })
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`)
  return { cos_key, cos_url, filename }
}

function createObjectURL(file: File): string {
  return URL.createObjectURL(file)
}

// ===== 新建结果弹窗 =====
function openResultModal() {
  // 默认填入当前 editableCurrentPrompt，方便迭代
  resultForm.value = {
    current_prompt: editableCurrentPrompt.value,
    notes: '',
    effect_rating: null,
  }
  inputImageFile.value = null
  inputImageUrl.value = ''
  outputImageFiles.value = []
  showResultModal.value = true
}

function handleInputImageSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  inputImageFile.value = file
  inputImageUrl.value = createObjectURL(file)
  target.value = ''
}

function handleOutputImagesSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const files = Array.from(target.files || [])
  if (files.length === 0) return
  for (const file of files) {
    outputImageFiles.value.push({ file, url: createObjectURL(file) })
  }
  target.value = ''
}

function removeOutputImage(index: number) {
  outputImageFiles.value.splice(index, 1)
}

async function submitResult() {
  if (!props.item?.id) return
  // 至少要有 prompt 或图片或备注
  const hasPrompt = resultForm.value.current_prompt.trim().length > 0
  const hasInputImage = !!inputImageFile.value
  const hasOutputImages = outputImageFiles.value.length > 0
  const hasNotes = resultForm.value.notes.trim().length > 0
  if (!hasPrompt && !hasInputImage && !hasOutputImages && !hasNotes) {
    alert('请至少填写 Prompt、上传图片或备注')
    return
  }
  creatingResult.value = true
  try {
    // 1. 先创建子结果（不传 images）
    const child: any = await apiClient.post(`/prompt-items/${props.item.id}/results`, {
      current_prompt: resultForm.value.current_prompt || null,
      notes: resultForm.value.notes || null,
      effect_rating: resultForm.value.effect_rating,
    })
    const childId = child.id

    // 2. 上传图片并注册
    const imagesToRegister: any[] = []

    // 输入参考图
    if (inputImageFile.value) {
      const uploaded = await uploadImageForItem(inputImageFile.value, childId)
      imagesToRegister.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        image_type: 'input',
        sort_order: 0,
      })
    }

    // 输出图片
    for (let i = 0; i < outputImageFiles.value.length; i++) {
      const { file } = outputImageFiles.value[i]
      const uploaded = await uploadImageForItem(file, childId)
      imagesToRegister.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        image_type: 'output',
        sort_order: i,
      })
    }

    // 3. 批量注册图片到子结果
    if (imagesToRegister.length > 0) {
      await apiClient.post(`/prompt-items/${childId}/images`, imagesToRegister)
    }

    showResultModal.value = false
    // 不自动覆盖当前 prompt，用户可能只是想记录一个结果
    await fetchItem()
  } catch (e) {
    console.error('Failed to create result', e)
    alert('保存失败，请重试')
  } finally {
    creatingResult.value = false
  }
}

// ===== 子结果操作 =====
function toggleExpandChild(id: string) {
  const next = new Set(expandedChildIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedChildIds.value = next
}

// 纯前端：将子结果的 current_prompt 填入左栏编辑框，不调 API
function overwriteCurrentPrompt(child: any) {
  if (!child.current_prompt) {
    alert('该结果没有 Prompt')
    return
  }
  editableCurrentPrompt.value = child.current_prompt
}

// 基于子结果的 prompt 迭代：关闭当前详情并通知父级打开新建弹窗
function forkFromChild(child: any) {
  if (!child.id) return
  confirm({ refresh: true, forkFrom: child })
}

async function updateChildRating(child: any, rating: number | null) {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}/results/${child.id}`, {
      effect_rating: rating,
    })
    child.effect_rating = rating
  } catch (e) {
    console.error('Failed to update child rating', e)
  }
}

async function updateChildNotes(child: any, notes: string) {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}/results/${child.id}`, { notes })
    child.notes = notes
  } catch (e) {
    console.error('Failed to update child notes', e)
  }
}

async function deleteChild(child: any) {
  if (!props.item?.id) return
  if (!confirm('确定删除这个结果吗？')) return
  try {
    await apiClient.delete(`/prompt-items/${props.item.id}/results/${child.id}`)
    await fetchItem()
  } catch (e) {
    console.error('Failed to delete child', e)
  }
}

// 获取指定对象中指定类型的图片
function getImages(target: any, type: 'input' | 'output'): any[] {
  if (!target?.images) return []
  return target.images.filter((img: any) => img.image_type === type)
}

// 获取子结果封面图：优先输出图，其次输入图
function getChildCoverImage(child: any): any | null {
  if (!child?.images?.length) return null
  const output = child.images.find((img: any) => img.image_type === 'output')
  if (output) return output
  const input = child.images.find((img: any) => img.image_type === 'input')
  if (input) return input
  return child.images[0]
}

function openChildDetail(child: any) {
  selectedChild.value = child
}

function closeChildDetail() {
  selectedChild.value = null
}

// 解码 Prompt 中的 HTML 实体，避免显示 &quot; 等字符
function decodeHtmlEntities(raw: string): string {
  const textarea = document.createElement('textarea')
  textarea.innerHTML = raw
  return textarea.value
}

// ===== 图片预览 =====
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
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-[100] flex items-center justify-center py-12 px-4 bg-black/40 backdrop-blur-md animate-fade-in">
    <div class="w-full max-w-[90rem] relative animate-slide-up flex flex-col h-[calc(100vh-6rem)] bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-3xl rounded-[2rem] shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
      <!-- 头部 -->
      <div class="flex items-center justify-between px-8 py-5 border-b border-gray-200/50 dark:border-white/10 shrink-0 bg-white/40 dark:bg-black/20">
        <div class="min-w-0">
          <h3 class="text-xl font-bold text-gray-900 dark:text-white tracking-tight truncate">
            {{ promptItem?.name || props.item?.name || 'Prompt Item 详情' }}
          </h3>
          <p class="text-xs text-gray-500 dark:text-gray-400 font-medium mt-1 truncate">{{ promptItem?.description || props.item?.description || '暂无描述' }}</p>
        </div>
        <button @click="close" class="p-2 bg-gray-200/50 dark:bg-gray-700/50 hover:bg-gray-300 dark:hover:bg-gray-600 text-gray-600 dark:text-gray-300 rounded-full transition-colors focus:outline-none shadow-sm shrink-0">
          <X class="w-5 h-5" />
        </button>
      </div>

      <div v-if="loading" class="flex-1 flex items-center justify-center">
        <div class="animate-spin rounded-full h-10 w-10 border-3 border-gray-300 border-t-blue-500" />
      </div>

      <div v-else class="flex-1 flex overflow-hidden">
        <!-- ===== 左栏：当前 Prompt & 操作 ===== -->
        <div class="w-[520px] shrink-0 border-r border-gray-200/50 dark:border-white/10 p-6 bg-gray-50/50 dark:bg-black/20 flex flex-col min-h-0 gap-5 overflow-y-auto custom-scrollbar">
          <!-- 当前 Prompt -->
          <section class="flex-1 flex flex-col min-h-0">
            <div class="flex items-center justify-between mb-3 shrink-0">
              <h4 class="text-sm font-bold text-gray-700 dark:text-gray-200 uppercase tracking-wider flex items-center gap-2">
                <FileText class="w-4 h-4 text-blue-500" />
                当前 Prompt
              </h4>
              <div class="flex items-center gap-2">
                <button
                  @click="saveCurrentPrompt"
                  :disabled="saving"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-green-500/10 text-green-600 dark:text-green-400 hover:bg-green-500/20 rounded-lg transition-colors disabled:opacity-50"
                >
                  <Check v-if="saved" class="w-3.5 h-3.5" />
                  <div v-else-if="saving" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-green-600/30 border-t-green-600 dark:border-green-400/30 dark:border-t-green-400" />
                  {{ saved ? '已保存' : '保存' }}
                </button>
                <button
                  @click="copyEffectivePrompt"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                >
                  <Check v-if="copied" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copied ? '已复制' : '复制 Prompt' }}
                </button>
              </div>
            </div>
            <div class="bg-gray-100/80 dark:bg-black/40 border border-gray-200/50 dark:border-white/5 rounded-xl p-4 flex-1 min-h-0 overflow-hidden flex flex-col">
              <textarea
                v-model="editableCurrentPrompt"
                placeholder="输入当前 Prompt..."
                class="w-full flex-1 min-h-0 px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-none font-mono leading-relaxed"
              ></textarea>
            </div>
          </section>

          <!-- 当前 Item 参考/结果图片 -->
          <section v-if="promptItem?.images?.length" class="shrink-0">
            <button
              @click="showCurrentImages = !showCurrentImages"
              class="w-full flex items-center gap-2.5 px-4 py-2.5 bg-white dark:bg-[#2c2c2e] border border-gray-200/50 dark:border-white/10 hover:border-purple-400 dark:hover:border-purple-500/50 rounded-xl transition-colors group"
            >
              <ImageIcon class="w-4 h-4 text-gray-400 group-hover:text-purple-500 transition-colors shrink-0" />
              <div class="flex-1 text-left min-w-0">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">参考与结果图片</div>
                <div class="text-sm font-medium truncate text-gray-800 dark:text-gray-100">
                  共 {{ promptItem.images.length }} 张
                </div>
              </div>
              <ChevronDown class="w-4 h-4 text-gray-400 group-hover:text-purple-500 transition-colors shrink-0" :class="showCurrentImages ? '' : '-rotate-90'" />
            </button>
            <div v-if="showCurrentImages" class="mt-3 space-y-3">
              <div v-if="getImages(promptItem, 'input').length">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">输入参考图</div>
                <div class="grid grid-cols-4 gap-2">
                  <div
                    v-for="img in getImages(promptItem, 'input')"
                    :key="img.id"
                    class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer"
                    @click="openImagePreview(img.cos_url)"
                  >
                    <img :src="img.cos_url" class="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                  </div>
                </div>
              </div>
              <div v-if="getImages(promptItem, 'output').length">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">输出图片</div>
                <div class="grid grid-cols-4 gap-2">
                  <div
                    v-for="img in getImages(promptItem, 'output')"
                    :key="img.id"
                    class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer"
                    @click="openImagePreview(img.cos_url)"
                  >
                    <img :src="img.cos_url" class="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 前置 Prompt -->
          <section class="shrink-0">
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

          <!-- 效果评价 -->
          <section class="shrink-0">
            <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2">Item 效果评价</div>
            <div class="flex items-center gap-2">
              <button @click="effectRating = 3; saveEffectRating()" :class="ratingButtonClass(effectRating, 3)">
                <ThumbsUp class="w-3.5 h-3.5" /> 好
              </button>
              <button @click="effectRating = 2; saveEffectRating()" :class="ratingButtonClass(effectRating, 2)">
                <Meh class="w-3.5 h-3.5" /> 中
              </button>
              <button @click="effectRating = 1; saveEffectRating()" :class="ratingButtonClass(effectRating, 1)">
                <ThumbsDown class="w-3.5 h-3.5" /> 差
              </button>
            </div>
          </section>

          <!-- 新建结果按钮 -->
          <section class="shrink-0">
            <button
              @click="openResultModal"
              class="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-xl transition-colors text-sm font-semibold border border-blue-500/20"
            >
              <Plus class="w-4 h-4" />
              新建结果
            </button>
          </section>
        </div>

        <!-- ===== 右栏：结果列表（children） ===== -->
        <div class="flex-1 flex flex-col overflow-hidden">
          <!-- 顶部标题栏 -->
          <div class="px-6 py-4 border-b border-gray-200/50 dark:border-white/10 bg-white/30 dark:bg-black/20 shrink-0 flex items-center gap-3">
            <span class="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <ImageIcon class="w-4 h-4" />
              结果列表 ({{ children.length }})
            </span>
          </div>

          <!-- 内容区 -->
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            <div v-if="children.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400 py-16">
              <ImageIcon class="w-16 h-16 mb-4 opacity-30" />
              <p class="text-sm">还没有任何结果</p>
              <p class="text-xs mt-1">点击左侧「新建结果」创建</p>
            </div>

            <div v-else class="grid grid-cols-2 gap-4">
              <div
                v-for="child in children"
                :key="child.id"
                class="relative group bg-white/50 dark:bg-[#2c2c2e]/50 border border-gray-200/50 dark:border-white/10 rounded-2xl overflow-hidden aspect-[3/4] hover:shadow-lg transition-all"
              >
                <!-- 顶部操作按钮 -->
                <div class="absolute top-2 right-2 z-20 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    v-if="child.current_prompt"
                    @click.stop="overwriteCurrentPrompt(child)"
                    class="p-1.5 bg-black/40 hover:bg-blue-500/80 text-white rounded-lg transition-colors"
                    title="覆盖到当前 prompt"
                  >
                    <ClipboardCopy class="w-3.5 h-3.5" />
                  </button>
                  <button
                    v-if="child.current_prompt"
                    @click.stop="forkFromChild(child)"
                    class="p-1.5 bg-black/40 hover:bg-purple-500/80 text-white rounded-lg transition-colors"
                    title="基于此 prompt 迭代"
                  >
                    <Sparkles class="w-3.5 h-3.5" />
                  </button>
                  <button
                    @click.stop="deleteChild(child)"
                    class="p-1.5 bg-black/40 hover:bg-red-500/80 text-white rounded-lg transition-colors"
                    title="删除"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>

                <!-- 中间可点击区域：有图显示单图，无图显示文字 -->
                <div @click="openChildDetail(child)" class="absolute inset-0 cursor-pointer">
                  <img
                    v-if="getChildCoverImage(child)"
                    :src="getChildCoverImage(child).cos_url"
                    class="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                  />
                  <div v-else class="w-full h-full p-5 flex items-center justify-center">
                    <p class="text-xs text-gray-600 dark:text-gray-300 font-mono line-clamp-6 leading-relaxed">{{ child.current_prompt || '无 Prompt' }}</p>
                  </div>
                </div>

                <!-- 底部信息栏：日期 + 评分 -->
                <div class="absolute bottom-0 left-0 right-0 p-2.5 bg-gradient-to-t from-black/70 via-black/40 to-transparent">
                  <div class="flex items-center justify-between">
                    <span class="text-[10px] text-white/90 font-medium">{{ new Date(child.created_at).toLocaleDateString() }}</span>
                    <div class="flex items-center gap-1">
                      <button
                        @click.stop="updateChildRating(child, 3)"
                        class="px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors"
                        :class="child.effect_rating === 3 ? 'bg-green-500 text-white' : 'bg-white/20 text-white/80 hover:bg-white/30'"
                      >好</button>
                      <button
                        @click.stop="updateChildRating(child, 2)"
                        class="px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors"
                        :class="child.effect_rating === 2 ? 'bg-yellow-500 text-white' : 'bg-white/20 text-white/80 hover:bg-white/30'"
                      >中</button>
                      <button
                        @click.stop="updateChildRating(child, 1)"
                        class="px-1.5 py-0.5 text-[10px] font-semibold rounded transition-colors"
                        :class="child.effect_rating === 1 ? 'bg-red-500 text-white' : 'bg-white/20 text-white/80 hover:bg-white/30'"
                      >差</button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ===== 子结果详情弹窗（左图右内容） ===== -->
      <div v-if="selectedChild" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in" @click.self="closeChildDetail">
        <div class="w-full max-w-4xl h-[80vh] max-h-[90vh] bg-white dark:bg-[#1c1c1e] rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden relative">
          <!-- 关闭按钮 -->
          <button @click="closeChildDetail" class="absolute top-4 right-4 z-30 p-2 rounded-full bg-black/30 hover:bg-black/50 text-white transition-colors">
            <X class="w-5 h-5" />
          </button>

          <!-- 主体：左侧 75% 图片，右侧内容 -->
          <div class="flex-1 relative overflow-hidden">
            <!-- 左侧图片，右侧渐变淡出 -->
            <img
              v-if="getChildCoverImage(selectedChild)"
              :src="getChildCoverImage(selectedChild).cos_url"
              class="absolute inset-y-0 left-0 w-[75%] h-full object-cover [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
            />
            <div v-else class="absolute inset-y-0 left-0 w-[75%] bg-gradient-to-br from-purple-400 to-blue-500 [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"></div>

            <!-- 查看图片小按钮 -->
            <button
              v-if="getChildCoverImage(selectedChild)"
              @click="openImagePreview(getChildCoverImage(selectedChild).cos_url)"
              class="absolute bottom-6 left-[calc(75%-3rem)] z-20 p-2.5 rounded-full bg-black/30 hover:bg-black/50 text-white transition-colors"
              title="查看图片"
            >
              <Maximize2 class="w-4 h-4" />
            </button>

            <!-- 右侧内容：左透右实的渐变背景 -->
            <div class="absolute inset-y-0 right-0 w-[48%] bg-gradient-to-r from-white/30 dark:from-[#1c1c1e]/30 to-white/90 dark:to-[#1c1c1e]/90 backdrop-blur-md overflow-y-auto custom-scrollbar p-8 pl-12 space-y-5 shadow-2xl">
              <!-- 时间与操作 -->
              <div class="flex items-center justify-between gap-4">
                <div class="text-xs font-semibold text-gray-400 dark:text-gray-500">
                  {{ new Date(selectedChild.created_at).toLocaleString() }}
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    v-if="selectedChild.current_prompt"
                    @click="overwriteCurrentPrompt(selectedChild); closeChildDetail()"
                    class="flex items-center gap-1 px-2 py-1 text-xs font-medium text-gray-400 hover:text-blue-500 hover:bg-blue-500/10 rounded-lg transition-colors"
                    title="覆盖到当前 prompt"
                  >
                    <ClipboardCopy class="w-3.5 h-3.5" />
                    覆盖
                  </button>
                  <button
                    v-if="selectedChild.current_prompt"
                    @click="forkFromChild(selectedChild)"
                    class="p-1.5 text-gray-400 hover:text-purple-500 hover:bg-purple-500/10 rounded-lg transition-colors"
                    title="基于此 prompt 迭代"
                  >
                    <Sparkles class="w-3.5 h-3.5" />
                  </button>
                  <button
                    @click="deleteChild(selectedChild)"
                    class="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                    title="删除"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <!-- Prompt 文本 -->
              <div v-if="selectedChild.current_prompt">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2">Prompt</div>
                <pre class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed bg-gray-100/50 dark:bg-black/30 rounded-xl p-4">{{ decodeHtmlEntities(selectedChild.current_prompt) }}</pre>
              </div>

              <!-- 输入参考图 -->
              <div v-if="getImages(selectedChild, 'input').length">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2">输入参考图</div>
                <div class="grid grid-cols-3 gap-2">
                  <div
                    v-for="img in getImages(selectedChild, 'input')"
                    :key="img.id"
                    class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer"
                    @click="openImagePreview(img.cos_url)"
                  >
                    <img :src="img.cos_url" class="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                  </div>
                </div>
              </div>

              <!-- 输出图片 -->
              <div v-if="getImages(selectedChild, 'output').length">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2">输出图片</div>
                <div class="grid grid-cols-3 gap-2">
                  <div
                    v-for="img in getImages(selectedChild, 'output')"
                    :key="img.id"
                    class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer"
                    @click="openImagePreview(img.cos_url)"
                  >
                    <img :src="img.cos_url" class="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                  </div>
                </div>
              </div>

              <!-- 效果评价 + 备注 -->
              <div class="flex flex-col sm:flex-row sm:items-center gap-3 pt-2">
                <div class="flex items-center gap-2">
                  <span class="text-xs text-gray-500 dark:text-gray-400">效果：</span>
                  <button @click="updateChildRating(selectedChild, 3)" :class="ratingButtonClass(selectedChild.effect_rating, 3)">好</button>
                  <button @click="updateChildRating(selectedChild, 2)" :class="ratingButtonClass(selectedChild.effect_rating, 2)">中</button>
                  <button @click="updateChildRating(selectedChild, 1)" :class="ratingButtonClass(selectedChild.effect_rating, 1)">差</button>
                </div>
                <input
                  :value="selectedChild.notes"
                  @change="updateChildNotes(selectedChild, ($event.target as HTMLInputElement).value)"
                  type="text"
                  placeholder="备注..."
                  class="flex-1 px-3 py-1.5 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-xs text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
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
            <div v-if="showAddPrePrompt" class="mb-4 p-4 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/50 dark:border-blue-500/30 rounded-xl">
              <div class="flex items-center justify-between mb-3">
                <span class="text-sm font-bold text-gray-700 dark:text-gray-200">新增前置 Prompt</span>
                <button @click="showAddPrePrompt = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
                  <X class="w-4 h-4" />
                </button>
              </div>
              <div class="space-y-3">
                <input v-model="addPrePromptForm.title" type="text" placeholder="标题" class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none" />
                <textarea v-model="addPrePromptForm.content" rows="5" placeholder="前置 Prompt 内容..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none resize-y font-mono"></textarea>
                <div class="flex justify-end gap-2">
                  <button @click="showAddPrePrompt = false" class="px-3 py-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">取消</button>
                  <button @click="addPrePrompt" :disabled="!addPrePromptForm.title.trim() || addingPrePrompt" class="px-4 py-1.5 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5">
                    <div v-if="addingPrePrompt" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
                    添加
                  </button>
                </div>
              </div>
            </div>

            <div v-if="prePrompts.length === 0 && !showAddPrePrompt" class="h-40 flex flex-col items-center justify-center text-gray-400">
              <Layers class="w-10 h-10 mb-2 opacity-30" />
              <p class="text-sm">还没有前置 Prompt</p>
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
              @click="clearPrePrompt"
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

      <!-- ===== 新建结果弹窗 ===== -->
      <div v-if="showResultModal" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="showResultModal = false">
        <div class="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
            <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <Plus class="w-4 h-4 text-blue-500" />
              新建结果
            </h5>
            <button @click="showResultModal = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
            <!-- Prompt（可选） -->
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                Prompt <span class="text-gray-400 font-normal">（可选，默认填入当前 Prompt 方便迭代）</span>
              </label>
              <textarea
                v-model="resultForm.current_prompt"
                rows="6"
                placeholder="本次结果对应的 Prompt..."
                class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"
              ></textarea>
            </div>

            <!-- 输入参考图（可选） -->
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                输入参考图 <span class="text-gray-400 font-normal">（可选）</span>
              </label>
              <input type="file" ref="inputImageFileRef" class="hidden" accept="image/*" @change="handleInputImageSelect" />
              <div
                v-if="!inputImageFile"
                @click="inputImageFileRef?.click()"
                class="cursor-pointer border-2 border-dashed border-gray-200 dark:border-white/10 rounded-lg py-6 flex flex-col items-center justify-center text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors"
              >
                <UploadCloud class="w-7 h-7 mb-1.5" />
                <p class="text-xs">点击上传输入参考图</p>
              </div>
              <div v-else class="relative h-32 rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 w-fit">
                <img :src="inputImageUrl" class="h-full object-cover" />
                <button
                  @click="inputImageFile = null; inputImageUrl = ''"
                  class="absolute top-2 right-2 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <!-- 输出图片（可选，多张） -->
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                输出图片 <span class="text-gray-400 font-normal">（可选，可多张）</span>
              </label>
              <input type="file" ref="outputImageFileRef" class="hidden" accept="image/*" multiple @change="handleOutputImagesSelect" />
              <div class="grid grid-cols-4 gap-2">
                <button
                  @click="outputImageFileRef?.click()"
                  class="aspect-square rounded-lg border-2 border-dashed border-gray-200 dark:border-white/10 flex items-center justify-center text-gray-400 hover:border-blue-400 hover:text-blue-500 transition-colors"
                >
                  <Plus class="w-6 h-6" />
                </button>
                <div
                  v-for="(item, idx) in outputImageFiles"
                  :key="idx"
                  class="aspect-square rounded-lg overflow-hidden relative group border border-gray-200/50 dark:border-white/10"
                >
                  <img :src="item.url" class="w-full h-full object-cover" />
                  <button
                    @click="removeOutputImage(idx)"
                    class="absolute top-1 right-1 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 class="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            <!-- 效果评价（可选） -->
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                效果评价 <span class="text-gray-400 font-normal">（可选）</span>
              </label>
              <div class="flex items-center gap-2">
                <button @click="resultForm.effect_rating = 3" :class="ratingButtonClass(resultForm.effect_rating, 3)">
                  <ThumbsUp class="w-3.5 h-3.5" /> 好
                </button>
                <button @click="resultForm.effect_rating = 2" :class="ratingButtonClass(resultForm.effect_rating, 2)">
                  <Meh class="w-3.5 h-3.5" /> 中
                </button>
                <button @click="resultForm.effect_rating = 1" :class="ratingButtonClass(resultForm.effect_rating, 1)">
                  <ThumbsDown class="w-3.5 h-3.5" /> 差
                </button>
              </div>
            </div>

            <!-- 备注（可选） -->
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
                备注 <span class="text-gray-400 font-normal">（可选）</span>
              </label>
              <input
                v-model="resultForm.notes"
                type="text"
                placeholder="结果说明..."
                class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end gap-2">
            <button @click="showResultModal = false" class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors">取消</button>
            <button
              @click="submitResult"
              :disabled="creatingResult"
              class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5"
            >
              <div v-if="creatingResult" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
              保存结果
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
