<script setup lang="ts">
import {
  X, Sparkles, Trash2, ClipboardCopy, Maximize2
} from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods, useFunctionComponent } from '@stardev/fn-component-gen'
import { apiClient } from '@/composables/useApi'
import { useConfirm } from '@/composables/useConfirm'
import ImagePreview from './ImagePreview.vue'

const props = defineProps<{
  child: any
  parentItem: any
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()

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
  <div v-if="visible" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in" @click.self="close">
    <div class="w-full max-w-4xl h-[80vh] max-h-[90vh] bg-white dark:bg-[#1c1c1e] rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden relative">
    <!-- 关闭按钮：右上角 -->
    <button @click="close" class="absolute top-4 right-4 z-30 p-2 rounded-full bg-black/20 dark:bg-white/10 hover:bg-black/30 dark:hover:bg-white/20 text-gray-800 dark:text-white transition-colors">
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
          <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider mb-2 shrink-0">Prompt</div>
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

        <div v-if="!getImages(child, 'input').length" class="flex items-center justify-center w-full h-full text-sm text-gray-400">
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
