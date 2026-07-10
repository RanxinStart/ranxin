<script setup lang="ts">
import {
  X, Sparkles, Trash2, ClipboardCopy, Maximize2, Copy, Check, Images
} from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useClipboard } from '@vueuse/core'
import { usePopupVisible, usePopupMethods, useFunctionComponent } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useConfirm } from '@/composables/useConfirm'
import ImagePreview from './ImagePreview.vue'
import OutputImageListModal from './OutputImageListModal.vue'

const props = defineProps<{
  child: any
  parentItem: any
  /** 该结果自己的前置 Prompt content（按 child.pre_prompt_id 查找，与父级独立） */
  prePromptContent?: string
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()

// 两个独立 clipboard 实例，各自维护 copied 状态
const { copy: copyCurrent, copied: copiedCurrent } = useClipboard()
const { copy: copyFull, copied: copiedFull } = useClipboard()

// 输出图片是否有变更（用于关闭时通知父组件刷新）
const imageChanged = ref(false)

/** 完整 Prompt：该结果自己的前置 + 当前 Prompt（与父级独立） */
const fullPrompt = computed(() => {
  const pre = props.prePromptContent || ''
  const cur = props.child?.current_prompt || ''
  return pre && cur ? `${pre}\n\n${cur}` : (pre || cur)
})

/** 复制当前 Prompt（不含前置） */
function copyCurrentPrompt() {
  copyCurrent(props.child?.current_prompt || '')
}

/** 完整复制：前置 + 当前 Prompt */
function copyFullPrompt() {
  copyFull(fullPrompt.value)
}

function getImages(target: any, type: 'input' | 'output'): any[] {
  if (!target?.images) return []
  return target.images.filter((img: any) => img.image_type === type)
}

function getChildCoverImage(child: any): any | null {
  if (!child?.images?.length) return null
  const output = child.images.find((img: any) => img.image_type === 'output')
  if (output) return output
  const input = child.images.find((img: any) => img.image_type === 'input')
  if (input) return input
  return child.images[0]
}

const outputImages = computed(() => getImages(props.child, 'output'))

/** 打开输出图片列表弹窗（新增/删除输出） */
async function openOutputList() {
  const result = await useFunctionComponent({
    component: OutputImageListModal,
    props: { child: props.child }
  })
  if (result?.changed) {
    // 更新 child.images 中的 output 部分（保留 input）
    const inputImgs = getImages(props.child, 'input')
    props.child.images = [...inputImgs, ...result.outputImages]
    imageChanged.value = true
  }
}

/** 关闭弹窗：若有图片变更则通知父组件刷新 */
function handleClose() {
  if (imageChanged.value) {
    confirm({ refresh: true })
  } else {
    close()
  }
}

function decodeHtmlEntities(raw: string): string {
  const textarea = document.createElement('textarea')
  textarea.innerHTML = raw
  return textarea.value
}

async function updateChildNotes(notes: string) {
  if (!props.parentItem?.id) return
  try {
    await apiClient.put(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`, { notes })
    props.child.notes = notes
  } catch (e) {
    console.error('Failed to update child notes', e)
  }
}

async function deleteChild() {
  if (!props.parentItem?.id) return
  const ok = await useConfirm({
    title: '删除结果',
    message: '确定删除这个结果吗？此操作不可撤销。',
    confirmText: '删除',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await apiClient.delete(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`)
    confirm({ deleted: true })
  } catch (e) {
    console.error('Failed to delete child', e)
  }
}

function overwriteCurrentPrompt() {
  if (!props.child.current_prompt) {
    alert('该结果没有 Prompt')
    return
  }
  confirm({ overwrite: true })
}

function forkFromChild() {
  confirm({ forkFrom: props.child })
}

function openImagePreview(url: string) {
  useFunctionComponent({
    component: ImagePreview,
    props: { url }
  })
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in" @click.self="handleClose">
    <div class="w-full max-w-4xl h-[80vh] max-h-[90vh] bg-white dark:bg-[#1c1c1e] rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden relative">
    <!-- 关闭按钮：右上角 -->
    <button @click="handleClose" class="absolute top-4 right-4 z-30 p-2 rounded-full bg-black/20 dark:bg-white/10 hover:bg-black/30 dark:hover:bg-white/20 text-gray-800 dark:text-white transition-colors">
      <X class="w-5 h-5" />
    </button>

    <!-- 上半部分：左侧 75% 图片，右侧只放 Prompt -->
    <div class="flex-1 relative min-h-0 overflow-hidden">
      <!-- 左侧图片，右侧渐变淡出 -->
      <img
        v-if="getChildCoverImage(child)"
        :src="getChildCoverImage(child).cos_url"
        class="absolute inset-y-0 left-0 w-[75%] h-full object-cover [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
      />
      <div v-else class="absolute inset-y-0 left-0 w-[75%] bg-gradient-to-br from-purple-400 to-blue-500 [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"></div>
      <!-- 背景图右下角查看按钮（背景图即输出图） -->
      <button
        v-if="getChildCoverImage(child)"
        @click="openImagePreview(getChildCoverImage(child).cos_url)"
        class="absolute bottom-4 right-[52%] z-20 p-2 rounded-full bg-black/40 hover:bg-black/60 text-white backdrop-blur-md transition-colors"
        title="查看背景图"
      >
        <Maximize2 class="w-4 h-4" />
      </button>

      <!-- 右侧：只放 Prompt -->
      <div class="absolute inset-y-0 right-0 w-[48%] bg-gradient-to-r from-white/30 dark:from-[#1c1c1e]/30 to-white/90 dark:to-[#1c1c1e]/90 backdrop-blur-md p-8 pl-12 shadow-2xl flex flex-col">
        <div v-if="child.current_prompt" class="flex flex-col min-h-0 flex-1">
          <div class="flex items-center justify-between mb-2 shrink-0">
            <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">Prompt</div>
            <div class="flex items-center gap-1.5">
              <button
                @click="copyCurrentPrompt"
                class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-md transition-colors"
              >
                <Check v-if="copiedCurrent" class="w-3 h-3" />
                <Copy v-else class="w-3 h-3" />
                {{ copiedCurrent ? '已复制' : '复制' }}
              </button>
              <button
                @click="copyFullPrompt"
                class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 rounded-md transition-colors"
                title="完整复制：该结果的前置 Prompt + 当前 Prompt"
              >
                <Check v-if="copiedFull" class="w-3 h-3" />
                <Copy v-else class="w-3 h-3" />
                {{ copiedFull ? '已复制' : '完整复制' }}
              </button>
            </div>
          </div>
          <pre class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed bg-gray-100/50 dark:bg-black/30 rounded-xl p-4 overflow-y-auto custom-scrollbar break-words flex-1 min-h-0">{{ decodeHtmlEntities(child.current_prompt) }}</pre>
        </div>
        <div v-else class="flex-1 flex items-center justify-center text-sm text-gray-400">
          该结果没有 Prompt
        </div>
      </div>
    </div>

    <!-- 底部长条：左侧输入输出图片，右侧功能操作区 -->
    <div class="h-32 shrink-0 bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur-xl border-t border-gray-200/50 dark:border-white/10 flex">
      <!-- 左侧图片区 -->
      <div class="flex-1 min-w-0 flex items-center gap-3 px-6 py-4 overflow-x-auto custom-scrollbar">
        <!-- 输出图片入口（只要有输出图就显示）：点击打开列表弹窗，支持新增/删除 -->
        <button
          v-if="outputImages.length >= 1"
          @click="openOutputList"
          class="relative w-24 h-24 rounded-lg overflow-hidden border border-blue-200/50 dark:border-blue-500/30 cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all shrink-0 group"
          title="查看全部输出图片"
        >
          <span class="absolute -top-2 left-1 z-10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider bg-blue-100 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 rounded backdrop-blur-sm">{{ outputImages.length }} 张输出</span>
          <img :src="outputImages[0].cos_url" class="w-full h-full object-cover" />
          <div class="absolute inset-0 bg-black/0 group-hover:bg-black/30 transition-colors flex items-center justify-center">
            <Images class="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow-lg" />
          </div>
        </button>

        <!-- 分隔线 -->
        <div v-if="outputImages.length >= 1 && getImages(child, 'input').length" class="w-px h-20 bg-gray-200/50 dark:bg-white/10 shrink-0"></div>

        <!-- 输入参考图：标签悬浮在图片左上角，不占布局行 -->
        <div v-if="getImages(child, 'input').length" class="relative flex gap-3 shrink-0">
          <span class="absolute -top-2 left-1 z-10 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-gray-400 rounded backdrop-blur-sm">{{ getImages(child, 'input').length }} 张参考图</span>
          <div
            v-for="img in getImages(child, 'input')"
            :key="img.id"
            @click="openImagePreview(img.cos_url)"
            class="w-24 h-24 rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all"
          >
            <img :src="img.cos_url" class="w-full h-full object-cover" />
          </div>
        </div>

        <div v-if="!getImages(child, 'input').length && outputImages.length === 0" class="flex items-center justify-center w-full h-full text-sm text-gray-400">
          暂无输入参考图
        </div>
      </div>

      <!-- 右侧操作区 -->
      <div class="w-96 shrink-0 border-l border-gray-200/50 dark:border-white/10 px-6 py-5 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
        <!-- 功能按钮 -->
        <div class="flex items-center gap-3">
          <button
            v-if="child.current_prompt"
            @click="overwriteCurrentPrompt"
            class="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
            title="覆盖到当前 prompt"
          >
            <ClipboardCopy class="w-4 h-4" />
            覆盖
          </button>
          <button
            v-if="child.current_prompt"
            @click="forkFromChild"
            class="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 rounded-lg transition-colors"
            title="基于此 prompt 迭代"
          >
            <Sparkles class="w-4 h-4" />
            迭代
          </button>
          <button
            @click="deleteChild"
            class="flex-1 flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
            title="删除"
          >
            <Trash2 class="w-4 h-4" />
            删除
          </button>
        </div>

        <!-- 备注 -->
        <input
          :value="child.notes"
          @change="updateChildNotes(($event.target as HTMLInputElement).value)"
          type="text"
          placeholder="备注..."
          class="w-full px-4 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
        />

        <!-- 时间 -->
        <div class="text-xs text-gray-400 dark:text-gray-500 text-right mt-auto">
          {{ new Date(child.created_at).toLocaleString() }}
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
