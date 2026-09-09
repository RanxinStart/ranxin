<script setup lang="ts">
import { ref, onMounted, computed } from 'vue'
import {
  X, Copy, Check, Image as ImageIcon, Plus,
  FileText, Layers, ChevronRight, ChevronDown, Sparkles,
  ClipboardCopy, Trash2
} from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods, useFunctionComponent } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useConfirm } from '@/composables/useConfirm'
import { useClipboard } from '@vueuse/core'
import { useImageUpload } from '@/composables/useImageUpload'
import ChildResultDetail from '@/popup/scene-manager/ChildResultDetail.vue'
import PrePromptManager from '@/popup/scene-manager/PrePromptManager.vue'
import ResultFormModal from '@/popup/scene-manager/ResultFormModal.vue'
import ImagePreview from '@/popup/scene-manager/ImagePreview.vue'

const props = defineProps<{
  item: any
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
// 两个独立 clipboard 实例，各自维护 copied 状态，避免两个复制按钮互相干扰
const { copy: copyCurrent, copied: copiedCurrent } = useClipboard()
const { copy: copyFull, copied: copiedFull } = useClipboard()
const { uploadImage } = useImageUpload()

// ===== 详情数据 =====
const promptItem = ref<any>(null)
const loading = ref(true)
const saving = ref(false)
const saved = ref(false)

// ===== 前置 Prompt =====
const prePrompts = ref<any[]>([])
const selectedPrePromptId = ref<string | null>(null)

// ===== 当前 Prompt 编辑 =====
const editableCurrentPrompt = ref('')

// ===== 子结果列表 =====
const children = ref<any[]>([])

// ===== 当前 Item 图片展示 =====
const showCurrentImages = ref(false)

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
})

function initFromProps() {
  editableCurrentPrompt.value = promptItem.value?.current_prompt || props.item?.current_prompt || ''
  selectedPrePromptId.value = promptItem.value?.pre_prompt_id || props.item?.pre_prompt_id || null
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

/** 复制当前 Prompt（不含前置） */
function copyCurrentPrompt() {
  copyCurrent(editableCurrentPrompt.value || '')
}

/** 完整复制：前置 + 当前 Prompt（拼接后的可用版本） */
function copyFullPrompt() {
  copyFull(effectivePrompt.value)
}

// ===== 图片上传 =====
// 使用公共 useImageUpload composable（转 WebP → hash 查重 → 上传 → 确认）
// COS 路径：ranxin-tools/scene-manager/{hash}.webp
const UPLOAD_OPTS = { app: 'ranxin-tools', tool: 'scene-manager' }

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

function clearPrePrompt() {
  selectedPrePromptId.value = null
  savePrePromptSelection()
}

// ===== 函数式弹框 =====
async function openPrePromptManager() {
  const result = await useFunctionComponent({
    component: PrePromptManager,
    props: { selectedPrePromptId: selectedPrePromptId.value }
  })
  if (result) {
    selectedPrePromptId.value = result.selectedId
    if (result.prePrompts) {
      prePrompts.value = result.prePrompts
    }
    await savePrePromptSelection()
  }
}

async function openResultModal() {
  const result = await useFunctionComponent({
    component: ResultFormModal,
    props: { initialPrompt: editableCurrentPrompt.value }
  })
  if (!result || !props.item?.id) return

  try {
    // 1. 先创建子结果（不传 images）
    const child: any = await apiClient.post(`/prompt-items/${props.item.id}/results`, {
      current_prompt: result.current_prompt,
    })
    const childId = child.id

    // 2. 上传图片并注册
    //    统一走 uploadImage：convertToWebP 会自动跳过 WebP 输入的重编码，
    //    hash 与首次上传一致 → 后端去重命中 → 直接复用 COS 对象，零质量损失
    const imagesToRegister: any[] = []

    // 输入参考图（多张）
    for (let i = 0; i < (result.inputImageFiles || []).length; i++) {
      const file = result.inputImageFiles[i]
      const uploaded = await uploadImage(file, UPLOAD_OPTS)
      imagesToRegister.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        image_type: 'input',
        sort_order: i,
        content_hash: uploaded.content_hash,
      })
    }

    // 输出结果图（单张）
    if (result.outputImageFile) {
      const uploaded = await uploadImage(result.outputImageFile, UPLOAD_OPTS)
      imagesToRegister.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        image_type: 'output',
        sort_order: 0,
        content_hash: uploaded.content_hash,
      })
    }

    // 3. 批量注册图片到子结果
    if (imagesToRegister.length > 0) {
      await apiClient.post(`/prompt-items/${childId}/images`, imagesToRegister)
    }

    await fetchItem()
  } catch (e) {
    console.error('Failed to create result', e)
    alert('保存失败，请重试')
  }
}

async function deleteChild(child: any) {
  if (!props.item?.id) return
  const ok = await useConfirm({
    title: '删除结果',
    message: '确定删除这个结果吗？此操作不可撤销。',
    confirmText: '删除',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await apiClient.delete(`/prompt-items/${props.item.id}/results/${child.id}`)
    await fetchItem()
  } catch (e) {
    console.error('Failed to delete child', e)
  }
}

async function openChildDetail(child: any) {
  // 子结果自己的前置 Prompt（按 child.pre_prompt_id 查找，与父级独立）
  const childPreContent = child.pre_prompt_id
    ? (prePrompts.value.find(p => p.id === child.pre_prompt_id)?.content || '')
    : ''
  const result = await useFunctionComponent({
    component: ChildResultDetail,
    props: {
      child,
      parentItem: promptItem.value || props.item,
      prePromptContent: childPreContent,
    }
  })
  if (result?.overwrite) {
    overwriteCurrentPrompt(child)
  }
  if (result?.forkFrom) {
    forkFromChild(result.forkFrom)
  }
  if (result?.deleted || result?.refresh) {
    await fetchItem()
  }
}

/** 多图预览：从第 index 张开始，可左右循环切换 */
function openImagePreview(urls: string[], index: number) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls, initialIndex: index }
  })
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

// 解码 Prompt 中的 HTML 实体，避免显示 &quot; 等字符
function decodeHtmlEntities(raw: string): string {
  const textarea = document.createElement('textarea')
  textarea.innerHTML = raw
  return textarea.value
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center py-12 px-4 bg-black/40 backdrop-blur-md animate-fade-in">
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
                  @click="copyCurrentPrompt"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                >
                  <Check v-if="copiedCurrent" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copiedCurrent ? '已复制' : '复制' }}
                </button>
                <button
                  @click="copyFullPrompt"
                  class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 rounded-lg transition-colors"
                  :title="`完整复制：前置 Prompt + 当前 Prompt`"
                >
                  <Check v-if="copiedFull" class="w-3.5 h-3.5" />
                  <Copy v-else class="w-3.5 h-3.5" />
                  {{ copiedFull ? '已复制' : '完整复制' }}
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
                    v-for="(img, idx) in getImages(promptItem, 'input')"
                    :key="img.id"
                    class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer"
                    @click="openImagePreview(getImages(promptItem, 'input').map((i: any) => i.cos_url), idx)"
                  >
                    <img :src="img.cos_url" class="w-full h-full object-cover hover:scale-105 transition-transform duration-300" />
                  </div>
                </div>
              </div>
              <div v-if="getImages(promptItem, 'output').length">
                <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-1">输出图片</div>
                <div class="grid grid-cols-4 gap-2">
                  <div
                    v-for="(img, idx) in getImages(promptItem, 'output')"
                    :key="img.id"
                    class="aspect-square rounded-xl overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer"
                    @click="openImagePreview(getImages(promptItem, 'output').map((i: any) => i.cos_url), idx)"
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
              @click="openPrePromptManager"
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

                <!-- 底部信息栏：日期 -->
                <div class="absolute bottom-0 left-0 right-0 p-2.5 bg-gradient-to-t from-black/70 via-black/40 to-transparent">
                  <span class="text-[10px] text-white/90 font-medium">{{ new Date(child.created_at).toLocaleDateString() }}</span>
                </div>
              </div>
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
