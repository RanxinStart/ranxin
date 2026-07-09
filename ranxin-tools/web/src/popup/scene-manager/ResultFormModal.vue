<script setup lang="ts">
import { ref } from 'vue'
import { X, Plus, UploadCloud, Trash2, Image as ImageIcon } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { useClipboardTray, TRAY_DRAG_MIME } from '@/composables/useClipboardTray'

const props = defineProps<{
  initialPrompt?: string
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
const { getItem } = useClipboardTray()

const form = ref({
  current_prompt: props.initialPrompt || '',
  notes: '',
})

// 输入参考图：多张
const inputImageFiles = ref<{ file: File; url: string }[]>([])
// 输出结果图：单张
const outputImageFile = ref<File | null>(null)
const outputImageUrl = ref('')
const inputImageFileRef = ref<HTMLInputElement | null>(null)
const outputImageFileRef = ref<HTMLInputElement | null>(null)
const submitting = ref(false)

// 拖拽高亮：记录当前悬停的目标区域
const dragOverTarget = ref<'input' | 'output' | null>(null)

function createObjectURL(file: File): string {
  return URL.createObjectURL(file)
}

function handleInputImagesSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const files = Array.from(target.files || [])
  if (files.length === 0) return
  for (const file of files) {
    inputImageFiles.value.push({ file, url: createObjectURL(file) })
  }
  target.value = ''
}

function handleOutputImageSelect(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  if (!file) return
  // 输出结果图只保留一张，新上传会替换旧的
  outputImageFile.value = file
  outputImageUrl.value = createObjectURL(file)
  target.value = ''
}

function removeInputImage(index: number) {
  inputImageFiles.value.splice(index, 1)
}

function clearOutputImage() {
  outputImageFile.value = null
  outputImageUrl.value = ''
}

/**
 * 从拖拽事件中提取图片 File：
 * 1. 优先读自定义 MIME（来自工具坞剪切板暂存盘）
 * 2. 兜底读 dataTransfer.files（来自系统外部拖入的图片文件）
 */
function extractFilesFromDrop(e: DragEvent): File[] {
  const dt = e.dataTransfer
  if (!dt) return []
  // 1. 工具坞拖出
  const trayId = dt.getData(TRAY_DRAG_MIME)
  if (trayId) {
    const item = getItem(trayId)
    if (item) return [item.file]
  }
  // 2. 外部文件拖入
  const external = Array.from(dt.files || []).filter(f => f.type.startsWith('image/'))
  return external
}

function onDragOver(e: DragEvent, target: 'input' | 'output') {
  e.preventDefault()
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
  dragOverTarget.value = target
}

function onDragLeave(target: 'input' | 'output') {
  if (dragOverTarget.value === target) dragOverTarget.value = null
}

function onDropInput(e: DragEvent) {
  e.preventDefault()
  dragOverTarget.value = null
  const files = extractFilesFromDrop(e)
  for (const file of files) {
    inputImageFiles.value.push({ file, url: createObjectURL(file) })
  }
}

function onDropOutput(e: DragEvent) {
  e.preventDefault()
  dragOverTarget.value = null
  const files = extractFilesFromDrop(e)
  if (files.length === 0) return
  // 输出结果图为单图，取第一张
  outputImageFile.value = files[0]
  outputImageUrl.value = createObjectURL(files[0])
}

function submit() {
  const hasPrompt = form.value.current_prompt.trim().length > 0
  const hasInputImages = inputImageFiles.value.length > 0
  const hasOutputImage = !!outputImageFile.value
  const hasNotes = form.value.notes.trim().length > 0
  if (!hasPrompt && !hasInputImages && !hasOutputImage && !hasNotes) {
    alert('请至少填写 Prompt、上传图片或备注')
    return
  }
  submitting.value = true
  confirm({
    current_prompt: form.value.current_prompt || null,
    notes: form.value.notes || null,
    inputImageFiles: inputImageFiles.value.map(f => f.file),
    outputImageFile: outputImageFile.value,
  })
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in" @click.self="close">
    <div class="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden">
      <div class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0">
        <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <Plus class="w-4 h-4 text-blue-500" />
          新建结果
        </h5>
        <button @click="close" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors">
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
            v-model="form.current_prompt"
            rows="6"
            placeholder="本次结果对应的 Prompt..."
            class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"
          ></textarea>
        </div>

        <!-- 输入参考图（可选，多张）— 紫色主题，区别于输出 -->
        <div
          @dragover="onDragOver($event, 'input')"
          @dragleave="onDragLeave('input')"
          @drop="onDropInput"
        >
          <label class="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <span class="text-purple-600 dark:text-purple-400">输入参考图</span>
            <span class="text-gray-400 font-normal">（可选，可多张，可从右侧工具坞拖入）</span>
          </label>
          <input type="file" ref="inputImageFileRef" class="hidden" accept="image/*" multiple @change="handleInputImagesSelect" />
          <div
            class="grid grid-cols-4 gap-2 rounded-lg transition-colors"
            :class="dragOverTarget === 'input' ? 'bg-purple-50 dark:bg-purple-500/10 p-1 -m-1' : ''"
          >
            <button
              @click="inputImageFileRef?.click()"
              class="aspect-square rounded-lg border-2 border-dashed flex items-center justify-center transition-colors"
              :class="dragOverTarget === 'input'
                ? 'border-purple-500 text-purple-500 bg-purple-50 dark:bg-purple-500/10'
                : 'border-purple-200 dark:border-purple-500/30 text-purple-400 hover:border-purple-400 hover:text-purple-500'"
            >
              <Plus class="w-6 h-6" />
            </button>
            <div
              v-for="(item, idx) in inputImageFiles"
              :key="idx"
              class="aspect-square rounded-lg overflow-hidden relative group border border-purple-200/50 dark:border-purple-500/30"
            >
              <img :src="item.url" class="w-full h-full object-cover" />
              <button
                @click="removeInputImage(idx)"
                class="absolute top-1 right-1 p-1 bg-purple-500/80 hover:bg-purple-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <Trash2 class="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <!-- 输出结果图（可选，单张）— 蓝色主题 -->
        <div
          @dragover="onDragOver($event, 'output')"
          @dragleave="onDragLeave('output')"
          @drop="onDropOutput"
        >
          <label class="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <span class="text-blue-600 dark:text-blue-400">输出结果图</span>
            <span class="text-gray-400 font-normal">（可选，单张，可从右侧工具坞拖入）</span>
          </label>
          <input type="file" ref="outputImageFileRef" class="hidden" accept="image/*" @change="handleOutputImageSelect" />
          <div
            v-if="!outputImageFile"
            @click="outputImageFileRef?.click()"
            class="cursor-pointer border-2 border-dashed rounded-lg py-6 flex flex-col items-center justify-center transition-colors"
            :class="dragOverTarget === 'output'
              ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10 text-blue-500'
              : 'border-gray-200 dark:border-white/10 text-gray-400 hover:border-blue-400 hover:text-blue-500'"
          >
            <UploadCloud class="w-7 h-7 mb-1.5" />
            <p class="text-xs">{{ dragOverTarget === 'output' ? '松开以上传' : '点击或拖入输出结果图' }}</p>
          </div>
          <div
            v-else
            class="relative h-32 rounded-lg overflow-hidden border w-fit transition-colors"
            :class="dragOverTarget === 'output'
              ? 'border-blue-500 ring-2 ring-blue-400'
              : 'border-gray-200/50 dark:border-white/10'"
          >
            <img :src="outputImageUrl" class="h-full object-cover" />
            <button
              @click="clearOutputImage"
              class="absolute top-2 right-2 p-1 bg-blue-500/80 hover:bg-blue-600 rounded-full text-white"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <!-- 备注（可选） -->
        <div>
          <label class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5">
            备注 <span class="text-gray-400 font-normal">（可选）</span>
          </label>
          <input
            v-model="form.notes"
            type="text"
            placeholder="结果说明..."
            class="w-full px-3 py-2 bg-white dark:bg-[#1c1c1e] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>
      <div class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end gap-2">
        <button @click="close" class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors">取消</button>
        <button
          @click="submit"
          :disabled="submitting"
          class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5"
        >
          <div v-if="submitting" class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white" />
          保存结果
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
