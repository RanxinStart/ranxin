<script setup lang="ts">
import { Plus, Trash2, UploadCloud, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { ref } from "vue";
import { extractImagesFromDrop } from "@/composables/useImageDrop";

const props = defineProps<{
  initialPrompt?: string;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

const form = ref({
  current_prompt: props.initialPrompt || "",
});

// 输入参考图：多张
const inputImages = ref<{ file: File; url: string }[]>([]);
// 输出结果图：单张
const outputImage = ref<{ file: File; url: string } | null>(null);
const inputImageFileRef = ref<HTMLInputElement | null>(null);
const outputImageFileRef = ref<HTMLInputElement | null>(null);
const submitting = ref(false);

// 拖拽高亮：记录当前悬停的目标区域
const dragOverTarget = ref<"input" | "output" | null>(null);

function createObjectURL(file: File): string {
  return URL.createObjectURL(file);
}

function handleInputImagesSelect(e: Event) {
  const target = e.target as HTMLInputElement;
  const files = Array.from(target.files || []);
  if (files.length === 0) return;
  for (const file of files) {
    inputImages.value.push({ file, url: createObjectURL(file) });
  }
  target.value = "";
}

function handleOutputImageSelect(e: Event) {
  const target = e.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;
  outputImage.value = { file, url: createObjectURL(file) };
  target.value = "";
}

function removeInputImage(index: number) {
  inputImages.value.splice(index, 1);
}

function clearOutputImage() {
  outputImage.value = null;
}

function onDragOver(e: DragEvent, target: "input" | "output") {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragOverTarget.value = target;
}

function onDragLeave(target: "input" | "output") {
  if (dragOverTarget.value === target) dragOverTarget.value = null;
}

async function onDropInput(e: DragEvent) {
  e.preventDefault();
  dragOverTarget.value = null;
  const files = await extractImagesFromDrop(e);
  for (const file of files) {
    inputImages.value.push({ file, url: createObjectURL(file) });
  }
}

async function onDropOutput(e: DragEvent) {
  e.preventDefault();
  dragOverTarget.value = null;
  const files = await extractImagesFromDrop(e);
  if (files.length === 0) return;
  outputImage.value = { file: files[0], url: createObjectURL(files[0]) };
}

function submit() {
  const hasPrompt = form.value.current_prompt.trim().length > 0;
  const hasInputImages = inputImages.value.length > 0;
  const hasOutputImage = !!outputImage.value;
  if (!hasPrompt && !hasInputImages && !hasOutputImage) {
    alert("请至少填写 Prompt 或上传图片");
    return;
  }
  submitting.value = true;
  confirm({
    current_prompt: form.value.current_prompt || null,
    inputImageFiles: inputImages.value.map((f) => f.file),
    outputImageFile: outputImage.value?.file || null,
  });
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#0b1020] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden"
    >
      <div
        class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0"
      >
        <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <Plus class="w-4 h-4 text-blue-500" />
          新建结果
        </h5>
        <button
          type="button"
          @click="close(undefined)"
          class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
        >
          <X class="w-5 h-5" />
        </button>
      </div>
      <div class="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
        <!-- Prompt（可选） -->
        <div>
          <label
            for="result-current-prompt"
            class="block text-xs font-semibold text-gray-600 dark:text-gray-300 mb-1.5"
          >
            Prompt
            <span class="text-gray-400 font-normal">（可选，默认填入当前 Prompt 方便迭代）</span>
          </label>
          <textarea
            id="result-current-prompt"
            v-model="form.current_prompt"
            rows="6"
            placeholder="本次结果对应的 Prompt..."
            class="w-full px-3 py-2 bg-white dark:bg-[#0b1020] border border-gray-200 dark:border-white/10 rounded-lg text-sm text-gray-800 dark:text-gray-100 focus:border-blue-500 focus:outline-none transition-colors resize-y font-mono"
          ></textarea>
        </div>

        <!-- 输入参考图（可选，多张）— 紫色主题，区别于输出 -->
        <article
          @dragover="onDragOver($event, 'input')"
          @dragleave="onDragLeave('input')"
          @drop="onDropInput"
        >
          <div class="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <span class="text-purple-600 dark:text-purple-400">输入参考图</span>
            <span class="text-gray-400 font-normal">（可选，可多张，可从右侧工具坞拖入）</span>
          </div>
          <input
            type="file"
            ref="inputImageFileRef"
            class="hidden"
            accept="image/*"
            multiple
            @change="handleInputImagesSelect"
          >
          <div
            class="grid grid-cols-4 gap-2 rounded-lg transition-colors"
            :class="dragOverTarget === 'input' ? 'bg-purple-50 dark:bg-purple-500/10 p-1 -m-1' : ''"
          >
            <button
              type="button"
              @click="inputImageFileRef?.click()"
              class="aspect-square rounded-lg border-2 border-dashed flex items-center justify-center transition-colors"
              :class="
                dragOverTarget === 'input'
                  ? 'border-purple-500 text-purple-500 bg-purple-50 dark:bg-purple-500/10'
                  : 'border-purple-200 dark:border-purple-500/30 text-purple-400 hover:border-purple-400 hover:text-purple-500'
              "
            >
              <Plus class="w-6 h-6" />
            </button>
            <div
              v-for="(item, idx) in inputImages"
              :key="idx"
              class="aspect-square rounded-lg overflow-hidden relative group border border-purple-200/50 dark:border-purple-500/30"
            >
              <img :src="item.url" alt="" class="w-full h-full object-cover">
              <button
                type="button"
                @click="removeInputImage(idx)"
                class="absolute top-1 right-1 p-1 bg-purple-500/80 hover:bg-purple-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <Trash2 class="w-3 h-3" />
              </button>
            </div>
          </div>
        </article>

        <!-- 输出结果图（可选，单张）— 蓝色主题 -->
        <article
          @dragover="onDragOver($event, 'output')"
          @dragleave="onDragLeave('output')"
          @drop="onDropOutput"
        >
          <div class="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <span class="text-blue-600 dark:text-blue-400">输出结果图</span>
            <span class="text-gray-400 font-normal">（可选，单张，可从右侧工具坞拖入）</span>
          </div>
          <input
            type="file"
            ref="outputImageFileRef"
            class="hidden"
            accept="image/*"
            @change="handleOutputImageSelect"
          >
          <button
            v-if="!outputImage"
            type="button"
            @click="outputImageFileRef?.click()"
            class="cursor-pointer border-2 border-dashed rounded-lg py-6 flex flex-col items-center justify-center transition-colors"
            :class="
              dragOverTarget === 'output'
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-500/10 text-blue-500'
                : 'border-gray-200 dark:border-white/10 text-gray-400 hover:border-blue-400 hover:text-blue-500'
            "
          >
            <UploadCloud class="w-7 h-7 mb-1.5" />
            <p class="text-xs">
              {{ dragOverTarget === "output" ? "松开以上传" : "点击或拖入输出结果图" }}
            </p>
          </button>
          <div
            v-else
            class="relative h-32 rounded-lg overflow-hidden border w-fit transition-colors"
            :class="
              dragOverTarget === 'output'
                ? 'border-blue-500 ring-2 ring-blue-400'
                : 'border-gray-200/50 dark:border-white/10'
            "
          >
            <img :src="outputImage.url" alt="" class="h-full object-cover">
            <button
              type="button"
              @click="clearOutputImage"
              class="absolute top-2 right-2 p-1 bg-blue-500/80 hover:bg-blue-600 rounded-full text-white"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </article>
      </div>
      <div
        class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end gap-2"
      >
        <button
          type="button"
          @click="close(undefined)"
          class="px-4 py-2 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 transition-colors"
        >
          取消
        </button>
        <button
          type="button"
          @click="submit"
          :disabled="submitting"
          class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors disabled:opacity-50 flex items-center gap-1.5"
        >
          <div
            v-if="submitting"
            class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white"
          />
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
