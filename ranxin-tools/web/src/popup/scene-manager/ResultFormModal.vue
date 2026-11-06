<script setup lang="ts">
import { Plus, Trash2, UploadCloud, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, ref } from "vue";
import BaseSelect from "@/components/BaseSelect.vue";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import type { PromptItem } from "./types";

const props = defineProps<{
  initialPrompt?: string;
  /** 可选场景列表（从主界面新建结果时传入，用于选择归属场景） */
  scenes?: PromptItem[];
  initialSceneId?: string | null;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

const form = ref({
  scene_id: props.initialSceneId || "",
  current_prompt: props.initialPrompt || "",
});

const showSceneSelector = computed(() => (props.scenes?.length || 0) > 0);

const sceneOptions = computed(() =>
  (props.scenes || []).map((scene) => ({
    value: scene.id,
    label: scene.name || "未命名场景",
  })),
);

function setScene(value: string | number | null) {
  form.value.scene_id = value ? String(value) : "";
}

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
  if (showSceneSelector.value && !form.value.scene_id) {
    alert("请先选择所属场景");
    return;
  }
  const hasPrompt = form.value.current_prompt.trim().length > 0;
  const hasInputImages = inputImages.value.length > 0;
  const hasOutputImage = !!outputImage.value;
  if (!hasPrompt && !hasInputImages && !hasOutputImage) {
    alert("请至少填写 Prompt 或上传图片");
    return;
  }
  submitting.value = true;
  confirm({
    parentId: showSceneSelector.value ? form.value.scene_id : undefined,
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
    class="fixed inset-0 z-50 bg-ink/30 backdrop-blur-md flex items-center justify-center p-8 animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="w-full max-w-3xl max-h-[85vh] bg-[rgba(253,250,244,0.95)] rounded-[3px] shadow-dialog border border-gold-line flex flex-col overflow-hidden"
    >
      <div class="flex items-center justify-between px-6 py-4 border-b border-gold-line shrink-0">
        <h5 class="font-serif font-bold text-ink flex items-center gap-2">
          <Plus class="w-4 h-4 text-gold" />
          新建结果
        </h5>
        <button
          type="button"
          @click="close(undefined)"
          class="text-ink-mute hover:text-ink transition-colors"
        >
          <X class="w-5 h-5" />
        </button>
      </div>
      <div class="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-4">
        <!-- 所属场景（从主界面新建时必选） -->
        <div v-if="showSceneSelector">
          <div class="block text-xs font-semibold text-ink-dim mb-1.5">
            所属场景 <span class="text-rose-700">*</span>
          </div>
          <BaseSelect
            :model-value="form.scene_id || null"
            :options="sceneOptions"
            placeholder="请选择场景"
            @update:model-value="setScene"
          />
        </div>

        <!-- Prompt（可选） -->
        <div>
          <label
            for="result-current-prompt"
            class="block text-xs font-semibold text-ink-dim mb-1.5"
          >
            Prompt
            <span class="text-ink-mute font-normal">（可选，默认填入当前 Prompt 方便迭代）</span>
          </label>
          <textarea
            id="result-current-prompt"
            v-model="form.current_prompt"
            rows="6"
            placeholder="本次结果对应的 Prompt..."
            class="w-full px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-sm text-ink focus:border-gold/50 focus:outline-none transition-colors resize-y font-mono"
          ></textarea>
        </div>

        <!-- 输入参考图（可选，多张）— 紫色主题，区别于输出 -->
        <article
          @dragover="onDragOver($event, 'input')"
          @dragleave="onDragLeave('input')"
          @drop="onDropInput"
        >
          <div class="block text-xs font-semibold mb-1.5 flex items-center gap-1.5">
            <span class="text-sakura">输入参考图</span>
            <span class="text-ink-mute font-normal">（可选，可多张，可从右侧工具坞拖入）</span>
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
            class="grid grid-cols-4 gap-2 rounded-[3px] transition-colors"
            :class="dragOverTarget === 'input' ? 'bg-sakura/10 p-1 -m-1' : ''"
          >
            <button
              type="button"
              @click="inputImageFileRef?.click()"
              class="aspect-square rounded-[3px] border-2 border-dashed flex items-center justify-center transition-colors"
              :class="
                dragOverTarget === 'input'
                  ? 'border-sakura/60 text-sakura bg-sakura/10'
                  : 'border-sakura/30 text-sakura/70 hover:border-sakura/60 hover:text-sakura'
              "
            >
              <Plus class="w-6 h-6" />
            </button>
            <div
              v-for="(item, idx) in inputImages"
              :key="idx"
              class="aspect-square rounded-[3px] overflow-hidden relative group border border-sakura/30"
            >
              <img :src="item.url" alt="" class="w-full h-full object-cover">
              <button
                type="button"
                @click="removeInputImage(idx)"
                class="absolute top-1 right-1 p-1 bg-sakura hover:bg-sakura-deep rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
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
            <span class="text-sky">输出结果图</span>
            <span class="text-ink-mute font-normal">（可选，单张，可从右侧工具坞拖入）</span>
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
            class="cursor-pointer border-2 border-dashed rounded-[3px] py-6 flex flex-col items-center justify-center transition-colors"
            :class="
              dragOverTarget === 'output'
                ? 'border-gold/60 bg-gold/10 text-gold'
                : 'border-gold-line text-ink-mute hover:border-gold/50 hover:text-gold'
            "
          >
            <UploadCloud class="w-7 h-7 mb-1.5" />
            <p class="text-xs">
              {{ dragOverTarget === "output" ? "松开以上传" : "点击或拖入输出结果图" }}
            </p>
          </button>
          <div
            v-else
            class="relative h-32 rounded-[3px] overflow-hidden border w-fit transition-colors"
            :class="
              dragOverTarget === 'output'
                ? 'border-gold/60 ring-2 ring-gold/25'
                : 'border-gold-line'
            "
          >
            <img :src="outputImage.url" alt="" class="h-full object-cover">
            <button
              type="button"
              @click="clearOutputImage"
              class="absolute top-2 right-2 p-1 bg-gold hover:bg-gold/85 rounded-full text-white"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </article>
      </div>
      <div class="px-6 py-4 border-t border-gold-line shrink-0 flex justify-end gap-2">
        <button
          type="button"
          @click="close(undefined)"
          class="px-4 py-2 text-sm text-ink-dim hover:text-ink transition-colors"
        >
          取消
        </button>
        <button
          type="button"
          @click="submit"
          :disabled="submitting"
          class="px-5 py-2 text-sm font-semibold bg-gold text-white rounded-[2px] hover:bg-gold/85 transition-colors disabled:opacity-50 flex items-center gap-1.5"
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
