<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import {
  X, Copy, Check, UploadCloud, Trash2, Image as ImageIcon, Plus,
  FileText, Layers, ChevronRight, Sparkles, RefreshCw, GitCommit,
  FolderArchive, ThumbsUp, ThumbsDown, Meh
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

const promptItem = ref<any>(null)
const loading = ref(true)
const saving = ref(false)
const saved = ref(false)

const prePrompts = ref<any[]>([])
const selectedPrePromptId = ref<string | null>(null)
const showPrePromptManager = ref(false)
const showAddPrePrompt = ref(false)
const addPrePromptForm = ref({ title: '', content: '' })
const addingPrePrompt = ref(false)
const deletingPrePromptId = ref<string | null>(null)
const expandedPrePromptIds = ref<Set<string>>(new Set())

const editableCurrentPrompt = ref('')
const effectRating = ref<number | null>(null)

const versions = ref<any[]>([])
const runs = ref<any[]>([])
const activeTab = ref<'versions' | 'runs'>('versions')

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

// ===== 模态框状态 =====
const showTextIterateModal = ref(false)
const textIterateForm = ref({ output_prompt: '', effect_rating: null as number | null, notes: '' })
const creatingTextIterate = ref(false)

const showImageToPromptModal = ref(false)
const imageToPromptForm = ref({ output_prompt: '', input_image_url: '', effect_rating: null as number | null, notes: '' })
const imageToPromptInputFile = ref<File | null>(null)
const imageToPromptInputUrl = ref('')
const creatingImageToPrompt = ref(false)
const imageToPromptInputFileRef = ref<HTMLInputElement | null>(null)

const showRunModal = ref(false)
const runForm = ref({
  input_image_url: '',
  notes: '',
  effect_rating: null as number | null,
})
const runInputFile = ref<File | null>(null)
const runInputUrl = ref('')
const runOutputFiles = ref<{ file: File; url: string }[]>([])
const runOutputFileRef = ref<HTMLInputElement | null>(null)
const runInputFileRef = ref<HTMLInputElement | null>(null)
const creatingRun = ref(false)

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
  await Promise.all([fetchVersions(), fetchRuns()])
  window.addEventListener('mousemove', handlePreviewMouseMove)
  window.addEventListener('mouseup', handlePreviewMouseUp)
  window.addEventListener('keydown', handlePreviewKeyDown)
})

onUnmounted(() => {
  window.removeEventListener('mousemove', handlePreviewMouseMove)
  window.removeEventListener('mouseup', handlePreviewMouseUp)
  window.removeEventListener('keydown', handlePreviewKeyDown)
})

watch(() => props.item?.id, () => {
  editableCurrentPrompt.value = props.item?.current_prompt || ''
  selectedPrePromptId.value = props.item?.pre_prompt_id || null
  effectRating.value = props.item?.effect_rating ?? null
})

function initFromProps() {
  editableCurrentPrompt.value = props.item?.current_prompt || ''
  selectedPrePromptId.value = props.item?.pre_prompt_id || null
  effectRating.value = props.item?.effect_rating ?? null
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
  } catch (e) {
    console.error('Failed to fetch prompt item', e)
  } finally {
    loading.value = false
  }
}

async function fetchVersions() {
  if (!props.item?.id) return
  try {
    versions.value = await apiClient.get(`/prompt-items/${props.item.id}/versions`)
  } catch (e) {
    console.error('Failed to fetch versions', e)
    versions.value = []
  }
}

async function fetchRuns() {
  if (!props.item?.id) return
  try {
    runs.value = await apiClient.get(`/prompt-items/${props.item.id}/runs`)
  } catch (e) {
    console.error('Failed to fetch runs', e)
    runs.value = []
  }
}

async function saveCurrentPrompt() {
  if (!props.item?.id) return
  saving.value = true
  try {
    await apiClient.put(`/prompt-items/${props.item.id}`, {
      name: promptItem.value?.name || props.item.name,
      description: promptItem.value?.description || props.item.description,
      current_prompt: editableCurrentPrompt.value,
      pre_prompt_id: selectedPrePromptId.value,
      effect_rating: effectRating.value,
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
      name: promptItem.value?.name || props.item.name,
      description: promptItem.value?.description || props.item.description,
      current_prompt: editableCurrentPrompt.value,
      pre_prompt_id: selectedPrePromptId.value,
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
      name: promptItem.value?.name || props.item.name,
      description: promptItem.value?.description || props.item.description,
      current_prompt: editableCurrentPrompt.value,
      pre_prompt_id: selectedPrePromptId.value,
      effect_rating: effectRating.value,
    })
  } catch (e) {
    console.error('Failed to save pre-prompt selection', e)
  }
}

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

// ===== 效果评分通用 =====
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

// ===== 图片上传 =====
async function uploadImage(file: File): Promise<{ cos_key: string; cos_url: string; filename: string }> {
  if (!props.item?.id) throw new Error('No item id')
  const { blob, filename } = await convertToWebP(file)
  const { upload_url, cos_key, cos_url }: any = await apiClient.post(`/prompt-items/${props.item.id}/upload-url`, {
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

// ===== 类型1：迭代 Prompt =====
function openTextIterateModal() {
  textIterateForm.value = {
    output_prompt: editableCurrentPrompt.value,
    effect_rating: null,
    notes: ''
  }
  showTextIterateModal.value = true
}

async function submitTextIterate() {
  if (!props.item?.id || !textIterateForm.value.output_prompt.trim()) return
  creatingTextIterate.value = true
  try {
    await apiClient.post(`/prompt-items/${props.item.id}/versions`, {
      source_type: 'text_iterate',
      output_prompt: textIterateForm.value.output_prompt,
      effect_rating: textIterateForm.value.effect_rating,
      notes: textIterateForm.value.notes,
    })
    showTextIterateModal.value = false
    editableCurrentPrompt.value = textIterateForm.value.output_prompt
    await Promise.all([fetchItem(), fetchVersions(), saveCurrentPrompt()])
  } catch (e) {
    console.error('Failed to create text iterate version', e)
    alert('保存失败，请重试')
  } finally {
    creatingTextIterate.value = false
  }
}

// ===== 类型2：看图改 Prompt =====
function openImageToPromptModal() {
  imageToPromptForm.value = {
    output_prompt: editableCurrentPrompt.value,
    input_image_url: '',
    effect_rating: null,
    notes: ''
  }
  imageToPromptInputFile.value = null
  imageToPromptInputUrl.value = ''
  showImageToPromptModal.value = true
}

function handleImageToPromptFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  imageToPromptInputFile.value = file
  imageToPromptInputUrl.value = createObjectURL(file)
  target.value = ''
}

async function submitImageToPrompt() {
  if (!props.item?.id || !imageToPromptForm.value.output_prompt.trim()) return
  creatingImageToPrompt.value = true
  try {
    let input_image_url = imageToPromptForm.value.input_image_url
    if (imageToPromptInputFile.value) {
      const uploaded = await uploadImage(imageToPromptInputFile.value)
      input_image_url = uploaded.cos_url
    }
    await apiClient.post(`/prompt-items/${props.item.id}/versions`, {
      source_type: 'image_to_prompt',
      output_prompt: imageToPromptForm.value.output_prompt,
      input_image_url,
      effect_rating: imageToPromptForm.value.effect_rating,
      notes: imageToPromptForm.value.notes,
    })
    showImageToPromptModal.value = false
    editableCurrentPrompt.value = imageToPromptForm.value.output_prompt
    await Promise.all([fetchItem(), fetchVersions(), saveCurrentPrompt()])
  } catch (e) {
    console.error('Failed to create image-to-prompt version', e)
    alert('保存失败，请重试')
  } finally {
    creatingImageToPrompt.value = false
  }
}

// ===== 类型3：生成归档 =====
function openRunModal() {
  runForm.value = { input_image_url: '', notes: '', effect_rating: null }
  runInputFile.value = null
  runInputUrl.value = ''
  runOutputFiles.value = []
  showRunModal.value = true
}

function handleRunInputFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  runInputFile.value = file
  runInputUrl.value = createObjectURL(file)
  target.value = ''
}

function handleRunOutputFileSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const files = Array.from(target.files || [])
  if (files.length === 0) return
  for (const file of files) {
    runOutputFiles.value.push({ file, url: createObjectURL(file) })
  }
  target.value = ''
}

function removeRunOutputFile(index: number) {
  runOutputFiles.value.splice(index, 1)
}

async function submitRun() {
  if (!props.item?.id || runOutputFiles.value.length === 0) return
  creatingRun.value = true
  try {
    let input_image_url = runForm.value.input_image_url
    if (runInputFile.value) {
      const uploaded = await uploadImage(runInputFile.value)
      input_image_url = uploaded.cos_url
    }
    const output_images: any[] = []
    for (let i = 0; i < runOutputFiles.value.length; i++) {
      const { file } = runOutputFiles.value[i]
      const uploaded = await uploadImage(file)
      output_images.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        sort_order: i,
      })
    }
    await apiClient.post(`/prompt-items/${props.item.id}/runs`, {
      input_image_url,
      output_images,
      effect_rating: runForm.value.effect_rating,
      notes: runForm.value.notes,
    })
    showRunModal.value = false
    await fetchRuns()
  } catch (e) {
    console.error('Failed to create generation run', e)
    alert('保存失败，请重试')
  } finally {
    creatingRun.value = false
  }
}

// ===== 版本历史操作 =====
async function updateVersionRating(vid: string, rating: number | null) {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}/versions/${vid}`, { effect_rating: rating })
    await fetchVersions()
  } catch (e) {
    console.error('Failed to update version rating', e)
  }
}

async function updateVersionNotes(vid: string, notes: string) {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}/versions/${vid}`, { notes })
  } catch (e) {
    console.error('Failed to update version notes', e)
  }
}

async function deleteVersion(vid: string) {
  if (!props.item?.id) return
  if (!confirm('确定删除这个版本记录吗？')) return
  try {
    await apiClient.delete(`/prompt-items/${props.item.id}/versions/${vid}`)
    await fetchVersions()
  } catch (e) {
    console.error('Failed to delete version', e)
  }
}

async function forkFromVersion(version: any) {
  if (!props.item?.id) return
  try {
    const newItem = await apiClient.post('/prompt-items', {
      name: `${promptItem.value?.name || '副本'} - 派生`,
      description: `派生自 ${promptItem.value?.name || ''}`,
      current_prompt: version.output_prompt,
      pre_prompt_id: promptItem.value?.pre_prompt_id || null,
    })
    confirm({ refresh: true, openItem: newItem })
  } catch (e) {
    console.error('Failed to fork from version', e)
    alert('复制失败，请重试')
  }
}

// ===== 生成归档操作 =====
async function updateRunRating(rid: string, rating: number | null) {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}/runs/${rid}`, { effect_rating: rating })
    await fetchRuns()
  } catch (e) {
    console.error('Failed to update run rating', e)
  }
}

async function updateRunNotes(rid: string, notes: string) {
  if (!props.item?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.item.id}/runs/${rid}`, { notes })
  } catch (e) {
    console.error('Failed to update run notes', e)
  }
}

async function deleteRun(rid: string) {
  if (!props.item?.id) return
  if (!confirm('确定删除这个生成归档吗？')) return
  try {
    await apiClient.delete(`/prompt-items/${props.item.id}/runs/${rid}`)
    await fetchRuns()
  } catch (e) {
    console.error('Failed to delete run', e)
  }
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
  <div v-if="visible" class="fixed inset-0 z-[100] flex items-start justify-center pt-12 pb-6 px-4 bg-black/40 backdrop-blur-md animate-fade-in">
    <div class="w-full max-w-[90rem] relative animate-slide-up flex flex-col h-[calc(100vh-4.5rem)] bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-3xl rounded-[2rem] shadow-2xl border border-white/20 dark:border-white/10 overflow-hidden">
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
        <div class="w-[520px] shrink-0 border-r border-gray-200/50 dark:border-white/10 p-6 bg-gray-50/50 dark:bg-black/20 flex flex-col min-h-0 gap-5">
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
                  {{ copied ? '已复制' : '复制有效 Prompt' }}
                </button>
              </div>
            </div>
            <div class="bg-gray-100/80 dark:bg-black/40 border border-gray-200/50 dark:border-white/5 rounded-xl p-4 flex-1 min-h-0 overflow-hidden flex flex-col">
              <textarea
                v-model="editableCurrentPrompt"
                placeholder="输入当前 Prompt..."
                class="w-full flex-1 min-h-0 px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-none font-mono leading-relaxed"
              ></textarea>
              <button
                @click="forkCurrentItem"
                class="mt-3 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 rounded-lg transition-colors"
              >
                <Sparkles class="w-3.5 h-3.5" />
                基于此 Prompt 新建 Item
              </button>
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

          <!-- 三种任务操作 -->
          <section class="shrink-0">
            <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2">任务操作</div>
            <div class="grid grid-cols-3 gap-2">
              <button
                @click="openTextIterateModal"
                class="flex flex-col items-center gap-1.5 px-3 py-3 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-xl transition-colors text-xs font-semibold"
              >
                <RefreshCw class="w-4 h-4" />
                迭代 Prompt
              </button>
              <button
                @click="openImageToPromptModal"
                class="flex flex-col items-center gap-1.5 px-3 py-3 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 rounded-xl transition-colors text-xs font-semibold"
              >
                <ImageIcon class="w-4 h-4" />
                看图改 Prompt
              </button>
              <button
                @click="openRunModal"
                class="flex flex-col items-center gap-1.5 px-3 py-3 bg-amber-500/10 text-amber-600 dark:text-amber-400 hover:bg-amber-500/20 rounded-xl transition-colors text-xs font-semibold"
              >
                <FolderArchive class="w-4 h-4" />
                生成归档
              </button>
            </div>
          </section>
        </div>

        <!-- ===== 右栏：版本历史 / 生成归档 ===== -->
        <div class="flex-1 flex flex-col overflow-hidden">
          <!-- Tabs -->
          <div class="px-6 py-4 border-b border-gray-200/50 dark:border-white/10 bg-white/30 dark:bg-black/20 shrink-0 flex items-center gap-3">
            <button
              @click="activeTab = 'versions'"
              class="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
              :class="activeTab === 'versions' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5'"
            >
              <GitCommit class="w-4 h-4" />
              版本历史 ({{ versions.length }})
            </button>
            <button
              @click="activeTab = 'runs'"
              class="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors"
              :class="activeTab === 'runs' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-white/5'"
            >
              <FolderArchive class="w-4 h-4" />
              生成归档 ({{ runs.length }})
            </button>
          </div>

          <!-- 内容区 -->
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
            <!-- 版本历史 -->
            <div v-if="activeTab === 'versions'" class="space-y-4">
              <div v-if="versions.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400 py-16">
                <GitCommit class="w-16 h-16 mb-4 opacity-30" />
                <p class="text-sm">还没有任何 Prompt 版本</p>
                <p class="text-xs mt-1">点击左侧「迭代 Prompt」或「看图改 Prompt」创建</p>
              </div>

              <div
                v-for="version in versions"
                :key="version.id"
                class="bg-white/50 dark:bg-[#2c2c2e]/50 border border-gray-200/50 dark:border-white/10 rounded-2xl p-5"
              >
                <div class="flex items-start justify-between gap-4 mb-3">
                  <div class="flex items-center gap-2 text-xs font-semibold text-gray-500 dark:text-gray-400">
                    <span
                      class="px-2 py-0.5 rounded-full"
                      :class="version.source_type === 'text_iterate' ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400' : 'bg-purple-500/10 text-purple-600 dark:text-purple-400'"
                    >
                      {{ version.source_type === 'text_iterate' ? '文本迭代' : '看图改 Prompt' }}
                    </span>
                    <span>{{ new Date(version.created_at).toLocaleString() }}</span>
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    <button @click="forkFromVersion(version)" class="p-1.5 text-gray-400 hover:text-purple-500 transition-colors" title="基于此 Prompt 新建 Item">
                      <Sparkles class="w-3.5 h-3.5" />
                    </button>
                    <button @click="deleteVersion(version.id)" class="p-1.5 text-gray-400 hover:text-red-500 transition-colors" title="删除">
                      <Trash2 class="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div class="mb-3">
                  <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">Output Prompt</div>
                  <pre class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed bg-gray-100/50 dark:bg-black/30 rounded-lg p-3">{{ version.output_prompt }}</pre>
                </div>

                <div v-if="version.input_image_url" class="mb-3">
                  <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">输入参考图</div>
                  <img :src="version.input_image_url" class="h-32 rounded-lg object-cover border border-gray-200/50 dark:border-white/10 cursor-pointer" @click="openImagePreview(version.input_image_url)" />
                </div>

                <div class="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div class="flex items-center gap-2">
                    <span class="text-xs text-gray-500 dark:text-gray-400">效果：</span>
                    <button @click="updateVersionRating(version.id, 3)" :class="ratingButtonClass(version.effect_rating, 3)">好</button>
                    <button @click="updateVersionRating(version.id, 2)" :class="ratingButtonClass(version.effect_rating, 2)">中</button>
                    <button @click="updateVersionRating(version.id, 1)" :class="ratingButtonClass(version.effect_rating, 1)">差</button>
                  </div>
                  <input
                    :value="version.notes"
                    @change="updateVersionNotes(version.id, ($event.target as HTMLInputElement).value)"
                    type="text"
                    placeholder="备注..."
                    class="flex-1 px-3 py-1.5 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-xs text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <!-- 生成归档 -->
            <div v-else class="space-y-4">
              <div v-if="runs.length === 0" class="h-full flex flex-col items-center justify-center text-gray-400 py-16">
                <FolderArchive class="w-16 h-16 mb-4 opacity-30" />
                <p class="text-sm">还没有任何生成归档</p>
                <p class="text-xs mt-1">点击左侧「生成归档」创建</p>
              </div>

              <div
                v-for="run in runs"
                :key="run.id"
                class="bg-white/50 dark:bg-[#2c2c2e]/50 border border-gray-200/50 dark:border-white/10 rounded-2xl p-5"
              >
                <div class="flex items-center justify-between gap-4 mb-3">
                  <div class="text-xs font-semibold text-gray-500 dark:text-gray-400">
                    {{ new Date(run.created_at).toLocaleString() }}
                  </div>
                  <button @click="deleteRun(run.id)" class="p-1.5 text-gray-400 hover:text-red-500 transition-colors" title="删除">
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>

                <div v-if="run.input_image_url" class="mb-3">
                  <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">输入参考图</div>
                  <img :src="run.input_image_url" class="h-32 rounded-lg object-cover border border-gray-200/50 dark:border-white/10 cursor-pointer" @click="openImagePreview(run.input_image_url)" />
                </div>

                <div class="mb-3">
                  <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">输出图片</div>
                  <div v-if="run.output_images?.length" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                    <div v-for="img in run.output_images" :key="img.id" class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer" @click="openImagePreview(img.cos_url)">
                      <img :src="img.cos_url" class="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                    </div>
                  </div>
                  <p v-else class="text-xs text-gray-400 italic">无输出图片</p>
                </div>

                <div class="flex flex-col sm:flex-row sm:items-center gap-3">
                  <div class="flex items-center gap-2">
                    <span class="text-xs text-gray-500 dark:text-gray-400">效果：</span>
                    <button @click="updateRunRating(run.id, 3)" :class="ratingButtonClass(run.effect_rating, 3)">好</button>
                    <button @click="updateRunRating(run.id, 2)" :class="ratingButtonClass(run.effect_rating, 2)">中</button>
                    <button @click="updateRunRating(run.id, 1)" :class="ratingButtonClass(run.effect_rating, 1)">差</button>
                  </div>
                  <input
                    :value="run.notes"
                    @change="updateRunNotes(run.id, ($event.target as HTMLInputElement).value)"
                    type="text"
                    placeholder="备注..."
                    class="flex-1 px-3 py-1.5 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-xs text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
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

      <!-- ===== 类型1：迭代 Prompt 弹框 ===== -->
      <div v-if="showTextIterateModal" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="showTextIterateModal = false">
        <div class="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
            <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <RefreshCw class="w-4 h-4 text-blue-500" />
              迭代 Prompt
            </h5>
            <button @click="showTextIterateModal = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">新版本 Prompt</label>
              <textarea v-model="textIterateForm.output_prompt" rows="10" placeholder="编辑新版本的 Prompt..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"></textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">效果评价</label>
              <div class="flex items-center gap-2">
                <button @click="textIterateForm.effect_rating = 3" :class="ratingButtonClass(textIterateForm.effect_rating, 3)">好</button>
                <button @click="textIterateForm.effect_rating = 2" :class="ratingButtonClass(textIterateForm.effect_rating, 2)">中</button>
                <button @click="textIterateForm.effect_rating = 1" :class="ratingButtonClass(textIterateForm.effect_rating, 1)">差</button>
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">备注</label>
              <input v-model="textIterateForm.notes" type="text" placeholder="版本说明..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none" />
            </div>
          </div>
          <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end gap-2">
            <button @click="showTextIterateModal = false" class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors">取消</button>
            <button @click="submitTextIterate" :disabled="creatingTextIterate || !textIterateForm.output_prompt.trim()" class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5">
              <div v-if="creatingTextIterate" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
              保存为新版本
            </button>
          </div>
        </div>
      </div>

      <!-- ===== 类型2：看图改 Prompt 弹框 ===== -->
      <div v-if="showImageToPromptModal" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="showImageToPromptModal = false">
        <div class="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
            <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <ImageIcon class="w-4 h-4 text-purple-500" />
              看图改 Prompt
            </h5>
            <button @click="showImageToPromptModal = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">输入参考图</label>
              <input type="file" ref="imageToPromptInputFileRef" class="hidden" accept="image/*" @change="handleImageToPromptFileSelect" />
              <div v-if="!imageToPromptInputFile && !imageToPromptForm.input_image_url" @click="imageToPromptInputFileRef?.click()" class="cursor-pointer border-2 border-dashed border-gray-200 dark:border-white/10 rounded-lg py-8 flex flex-col items-center justify-center text-gray-400 hover:border-purple-400 hover:text-purple-500 transition-colors">
                <UploadCloud class="w-7 h-7 mb-1.5" />
                <p class="text-xs">点击上传参考图</p>
              </div>
              <div v-else class="relative h-40 rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 w-fit">
                <img :src="imageToPromptInputUrl || imageToPromptForm.input_image_url" class="h-full object-cover" />
                <button @click="imageToPromptInputFile = null; imageToPromptInputUrl = ''; imageToPromptForm.input_image_url = ''" class="absolute top-2 right-2 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white">
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
              <div class="mt-2 text-xs text-gray-500 dark:text-gray-400">或粘贴图片 URL：</div>
              <input v-model="imageToPromptForm.input_image_url" type="text" placeholder="https://..." class="mt-1 w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">新版本 Prompt</label>
              <textarea v-model="imageToPromptForm.output_prompt" rows="8" placeholder="根据参考图调整后的 Prompt..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"></textarea>
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">效果评价</label>
              <div class="flex items-center gap-2">
                <button @click="imageToPromptForm.effect_rating = 3" :class="ratingButtonClass(imageToPromptForm.effect_rating, 3)">好</button>
                <button @click="imageToPromptForm.effect_rating = 2" :class="ratingButtonClass(imageToPromptForm.effect_rating, 2)">中</button>
                <button @click="imageToPromptForm.effect_rating = 1" :class="ratingButtonClass(imageToPromptForm.effect_rating, 1)">差</button>
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">备注</label>
              <input v-model="imageToPromptForm.notes" type="text" placeholder="版本说明..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none" />
            </div>
          </div>
          <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end gap-2">
            <button @click="showImageToPromptModal = false" class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors">取消</button>
            <button @click="submitImageToPrompt" :disabled="creatingImageToPrompt || !imageToPromptForm.output_prompt.trim()" class="px-5 py-2 text-sm font-semibold bg-purple-500 text-white rounded-lg hover:bg-purple-600 transition-colors disabled:opacity-50 flex items-center gap-1.5">
              <div v-if="creatingImageToPrompt" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
              保存为新版本
            </button>
          </div>
        </div>
      </div>

      <!-- ===== 类型3：生成归档 弹框 ===== -->
      <div v-if="showRunModal" class="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="showRunModal = false">
        <div class="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
            <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              <FolderArchive class="w-4 h-4 text-amber-500" />
              生成归档
            </h5>
            <button @click="showRunModal = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
              <X class="w-5 h-5" />
            </button>
          </div>
          <div class="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">输入参考图（可选）</label>
              <input type="file" ref="runInputFileRef" class="hidden" accept="image/*" @change="handleRunInputFileSelect" />
              <div v-if="!runInputFile && !runForm.input_image_url" @click="runInputFileRef?.click()" class="cursor-pointer border-2 border-dashed border-gray-200 dark:border-white/10 rounded-lg py-6 flex flex-col items-center justify-center text-gray-400 hover:border-amber-400 hover:text-amber-500 transition-colors">
                <UploadCloud class="w-7 h-7 mb-1.5" />
                <p class="text-xs">点击上传输入参考图</p>
              </div>
              <div v-else class="relative h-32 rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 w-fit">
                <img :src="runInputUrl || runForm.input_image_url" class="h-full object-cover" />
                <button @click="runInputFile = null; runInputUrl = ''; runForm.input_image_url = ''" class="absolute top-2 right-2 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white">
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
              <input v-model="runForm.input_image_url" type="text" placeholder="或粘贴图片 URL..." class="mt-2 w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none" />
            </div>

            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">输出图片 <span class="text-red-500">*</span></label>
              <input type="file" ref="runOutputFileRef" class="hidden" accept="image/*" multiple @change="handleRunOutputFileSelect" />
              <div class="grid grid-cols-4 gap-2">
                <button @click="runOutputFileRef?.click()" class="aspect-square rounded-lg border-2 border-dashed border-gray-200 dark:border-white/10 flex items-center justify-center text-gray-400 hover:border-amber-400 hover:text-amber-500 transition-colors">
                  <Plus class="w-6 h-6" />
                </button>
                <div v-for="(item, idx) in runOutputFiles" :key="idx" class="aspect-square rounded-lg overflow-hidden relative group border border-gray-200/50 dark:border-white/10">
                  <img :src="item.url" class="w-full h-full object-cover" />
                  <button @click="removeRunOutputFile(idx)" class="absolute top-1 right-1 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity">
                    <Trash2 class="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">效果评价</label>
              <div class="flex items-center gap-2">
                <button @click="runForm.effect_rating = 3" :class="ratingButtonClass(runForm.effect_rating, 3)">好</button>
                <button @click="runForm.effect_rating = 2" :class="ratingButtonClass(runForm.effect_rating, 2)">中</button>
                <button @click="runForm.effect_rating = 1" :class="ratingButtonClass(runForm.effect_rating, 1)">差</button>
              </div>
            </div>

            <div>
              <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">备注</label>
              <input v-model="runForm.notes" type="text" placeholder="生成备注..." class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none" />
            </div>
          </div>
          <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end gap-2">
            <button @click="showRunModal = false" class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors">取消</button>
            <button @click="submitRun" :disabled="creatingRun || runOutputFiles.length === 0" class="px-5 py-2 text-sm font-semibold bg-amber-500 text-white rounded-lg hover:bg-amber-600 transition-colors disabled:opacity-50 flex items-center gap-1.5">
              <div v-if="creatingRun" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
              保存归档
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
