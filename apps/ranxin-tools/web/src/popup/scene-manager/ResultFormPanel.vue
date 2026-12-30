<script setup lang="ts">
import {
  Check,
  CircleAlert,
  ClipboardPaste,
  Image as ImageIcon,
  Images,
  Plus,
  Trash2,
  UploadCloud,
  X,
} from "@lucide/vue";
import { computed, ref, watch } from "vue";
import BaseSelect from "@/components/BaseSelect.vue";
import ImageClipboardImport from "@/components/ImageClipboardImport.vue";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import type { ResultFormModalResult } from "./types";
import { type PromptItem, SCENE_CATEGORIES } from "./types";

/**
 * 新建结果表单（纯内容，无弹窗外壳）。
 * 既被 ResultFormModal 包在弹窗里给 legacy 路由用，
 * 也内嵌在场景参数管理器桌面 app 的窗口里，后者可与右侧剪切板同屏拖拽图片。
 */
const props = defineProps<{
  initialPrompt?: string;
  scenes?: PromptItem[];
  initialSceneId?: string | null;
  /** app 内嵌模式：隐藏“取消”按钮上方的弹窗痕迹，由外部关闭按钮控制 */
  embedded?: boolean;
}>();
const emit = defineEmits<{
  submit: [result: ResultFormModalResult];
  cancel: [];
}>();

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
const selectedScene = computed(
  () => (props.scenes || []).find((scene) => scene.id === form.value.scene_id) || null,
);

function sceneCategoryLabel(scene: PromptItem | null): string {
  if (!scene) return "";
  return SCENE_CATEGORIES.find((c) => c.value === scene.category)?.label || "场景";
}
function setScene(value: string | number | null) {
  form.value.scene_id = value ? String(value) : "";
}
function applyScenePrompt() {
  if (selectedScene.value?.current_prompt) {
    form.value.current_prompt = selectedScene.value.current_prompt;
  }
}

const inputImages = ref<{ file: File; url: string }[]>([]);
const outputImage = ref<{ file: File; url: string } | null>(null);
const outputIsSvg = computed(() => {
  const file = outputImage.value?.file;
  if (!file) return false;
  return file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
});
const inputImageFileRef = ref<HTMLInputElement | null>(null);
const outputImageFileRef = ref<HTMLInputElement | null>(null);
const submitting = ref(false);
const error = ref<string | null>(null);
const dragOverTarget = ref<"input" | "output" | null>(null);

const promptCount = computed(() => form.value.current_prompt.trim().length);
const hasContent = computed(
  () => promptCount.value > 0 || inputImages.value.length > 0 || !!outputImage.value,
);
const canSubmit = computed(
  () =>
    hasContent.value && (!showSceneSelector.value || !!form.value.scene_id) && !submitting.value,
);

watch(
  [
    () => form.value.current_prompt,
    () => form.value.scene_id,
    () => inputImages.value.length,
    outputImage,
  ],
  () => {
    error.value = null;
  },
);

function createObjectURL(file: File): string {
  return URL.createObjectURL(file);
}
function handleInputImagesSelect(e: Event) {
  const target = e.target as HTMLInputElement;
  addInputFiles(Array.from(target.files ?? []));
  target.value = "";
}
function handleOutputImageSelect(e: Event) {
  const target = e.target as HTMLInputElement;
  setOutputFiles(Array.from(target.files ?? []));
  target.value = "";
}
function addInputFiles(files: File[]) {
  if (submitting.value) return;
  for (const file of files) inputImages.value.push({ file, url: createObjectURL(file) });
}
function setOutputFiles(files: File[]) {
  const file = files[0];
  if (!file || submitting.value) return;
  outputImage.value = { file, url: createObjectURL(file) };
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
function onDragLeave(e: DragEvent, target: "input" | "output") {
  const next = e.relatedTarget as Node | null;
  if (next && (e.currentTarget as HTMLElement).contains(next)) return;
  if (dragOverTarget.value === target) dragOverTarget.value = null;
}
async function onDropInput(e: DragEvent) {
  e.preventDefault();
  dragOverTarget.value = null;
  addInputFiles(await extractImagesFromDrop(e));
}
async function onDropOutput(e: DragEvent) {
  e.preventDefault();
  dragOverTarget.value = null;
  setOutputFiles(await extractImagesFromDrop(e));
}
function submit() {
  if (showSceneSelector.value && !form.value.scene_id) {
    error.value = "请先选择所属场景";
    return;
  }
  if (!hasContent.value) {
    error.value = "请至少填写 Prompt 或上传一张图片";
    return;
  }
  error.value = null;
  submitting.value = true;
  emit("submit", {
    parentId: showSceneSelector.value ? form.value.scene_id : undefined,
    current_prompt: form.value.current_prompt || null,
    inputImageFiles: inputImages.value.map((f) => f.file),
    outputImageFile: outputImage.value?.file || null,
  });
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <!-- 头部 -->
    <header
      class="px-4 sm:px-5 pt-4 pb-3 border-b border-gold-line shrink-0 flex items-start justify-between gap-3"
    >
      <div class="flex items-start gap-3 min-w-0">
        <div
          class="w-10 h-10 rounded-[3px] bg-sky/[0.08] border border-gold-line grid place-items-center shrink-0"
        >
          <Plus class="w-5 h-5 text-sky" />
        </div>
        <div class="min-w-0">
          <p class="text-[9px] font-semibold tracking-[0.22em] uppercase text-sky/70">
            Result Entry
          </p>
          <h3 class="font-serif text-lg font-bold text-ink leading-tight mt-0.5">新建结果</h3>
          <p class="text-[11px] text-ink-mute mt-1 truncate">
            记录一次产出：Prompt、参考图与最终结果图
          </p>
        </div>
      </div>
      <button
        type="button"
        @click="emit('cancel')"
        class="p-1.5 bg-ink/[0.04] hover:bg-ink/[0.1] text-ink-dim rounded-full transition-colors shrink-0"
        title="关闭"
      >
        <X class="w-4.5 h-4.5" />
      </button>
    </header>

    <!-- 双栏主体 -->
    <div
      class="flex-1 min-h-0 grid md:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] overflow-y-auto md:overflow-hidden custom-scrollbar"
    >
      <!-- 左：场景 + Prompt -->
      <section
        class="px-4 sm:px-5 py-5 space-y-5 border-b md:border-b-0 md:border-r border-gold-line bg-white/25 md:overflow-y-auto custom-scrollbar flex flex-col"
      >
        <div v-if="showSceneSelector">
          <div class="flex items-baseline justify-between mb-1.5">
            <span class="text-xs font-semibold text-ink-dim"
              >所属场景 <span class="text-sakura">*</span></span
            >
            <span class="text-[10px] text-ink-mute">决定记录归属的分类</span>
          </div>
          <BaseSelect
            :model-value="form.scene_id || null"
            :options="sceneOptions"
            placeholder="请选择场景"
            @update:model-value="setScene"
          />
          <div
            v-if="selectedScene"
            class="mt-2.5 rounded-[3px] border border-gold-line bg-gradient-to-br from-paper-soft to-paper-deep/60 px-3.5 py-3"
          >
            <div class="flex items-center gap-2 min-w-0">
              <span
                class="px-1.5 py-0.5 text-[9px] font-semibold rounded-[2px] bg-white/70 border border-gold-line text-ink-dim shrink-0"
                >{{
                  sceneCategoryLabel(selectedScene)
                }}</span
              >
              <span class="text-sm font-semibold text-ink truncate">{{
                selectedScene.name || "未命名场景"
              }}</span>
            </div>
            <p class="text-[11px] text-ink-mute mt-1 line-clamp-2 leading-relaxed">
              {{ selectedScene.description || "暂无描述" }}
            </p>
          </div>
        </div>

        <div class="flex-1 min-h-0 flex flex-col">
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <label for="result-current-prompt" class="text-xs font-semibold text-ink-dim">
              Prompt <span class="text-ink-mute font-normal">（可选）</span>
            </label>
            <button
              v-if="selectedScene?.current_prompt"
              type="button"
              @click="applyScenePrompt"
              class="flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
            >
              <ClipboardPaste class="w-3.5 h-3.5" />
              使用场景 Prompt
            </button>
          </div>
          <textarea
            id="result-current-prompt"
            v-model="form.current_prompt"
            placeholder="本次结果对应的 Prompt，可留空..."
            class="w-full flex-1 min-h-[140px] bg-white/70 border border-gold-line rounded-[2px] px-3.5 py-3 text-sm text-ink outline-none transition-colors resize-none focus:bg-paper-soft focus:border-gold/50 focus:ring-1 focus:ring-gold/20 font-mono leading-relaxed placeholder:text-ink-mute"
          ></textarea>
          <div class="flex items-center justify-between mt-1.5 text-[10px] text-ink-mute">
            <span class="tabular-nums">{{ promptCount }} 字符</span>
            <span>Prompt / 参考图 / 结果图至少提供一项</span>
          </div>
        </div>
      </section>

      <!-- 右：图片 -->
      <section class="px-4 sm:px-5 py-5 space-y-6 md:overflow-y-auto custom-scrollbar">
        <article
          class="p-2 -m-2 rounded-[3px] transition-colors"
          :class="dragOverTarget === 'input' ? 'bg-sakura/[0.06] ring-1 ring-sakura/30' : ''"
          @dragover="onDragOver($event, 'input')"
          @dragleave="onDragLeave($event, 'input')"
          @drop="onDropInput"
        >
          <div class="flex items-baseline justify-between gap-2 mb-2">
            <span class="flex items-center gap-1.5 text-xs font-semibold text-sakura shrink-0">
              <Images class="w-3.5 h-3.5" />
              输入参考图
            </span>
            <span class="text-[10px] text-ink-mute truncate">可多张 · 支持 SVG · 支持拖入</span>
          </div>
          <input
            ref="inputImageFileRef"
            type="file"
            class="hidden"
            accept="image/*"
            multiple
            @change="handleInputImagesSelect"
          >
          <ImageClipboardImport
            class="mb-2"
            label="粘贴参考图"
            :disabled="submitting"
            @files="addInputFiles"
          />
          <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
            <button
              type="button"
              @click="inputImageFileRef?.click()"
              class="aspect-square rounded-[3px] border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-colors"
              :class="
                dragOverTarget === 'input'
                  ? 'border-sakura/60 text-sakura bg-sakura/10'
                  : 'border-sakura/25 text-sakura/70 hover:border-sakura/60 hover:text-sakura hover:bg-sakura/[0.04]'
              "
            >
              <Plus class="w-5 h-5" />
              <span class="text-[10px]">添加</span>
            </button>
            <div
              v-for="(item, idx) in inputImages"
              :key="item.url"
              class="aspect-square rounded-[3px] overflow-hidden relative group border border-sakura/30 bg-paper"
            >
              <img :src="item.url" alt="" class="w-full h-full object-cover">
              <span
                class="absolute top-1 left-1 px-1 py-0.5 text-[9px] font-semibold rounded-[2px] bg-ink/55 text-white backdrop-blur-sm"
                >{{
                  idx + 1
                }}</span
              >
              <button
                type="button"
                @click="removeInputImage(idx)"
                class="absolute top-1 right-1 p-1 bg-sakura hover:bg-sakura-deep rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
                title="移除"
              >
                <Trash2 class="w-3 h-3" />
              </button>
            </div>
          </div>
        </article>

        <article
          class="p-2 -m-2 rounded-[3px] transition-colors"
          :class="dragOverTarget === 'output' ? 'bg-sky/[0.06] ring-1 ring-sky/30' : ''"
          @dragover="onDragOver($event, 'output')"
          @dragleave="onDragLeave($event, 'output')"
          @drop="onDropOutput"
        >
          <div class="flex items-baseline justify-between gap-2 mb-2">
            <span class="flex items-center gap-1.5 text-xs font-semibold text-sky shrink-0">
              <ImageIcon class="w-3.5 h-3.5" />
              输出结果图
            </span>
            <span class="text-[10px] text-ink-mute truncate">单张 · 支持 SVG · 支持拖入</span>
          </div>
          <input
            ref="outputImageFileRef"
            type="file"
            class="hidden"
            accept="image/*"
            @change="handleOutputImageSelect"
          >
          <ImageClipboardImport
            class="mb-2"
            label="粘贴结果图"
            :disabled="submitting"
            @files="setOutputFiles"
          />
          <button
            v-if="!outputImage"
            type="button"
            @click="outputImageFileRef?.click()"
            class="w-full rounded-[3px] border-2 border-dashed flex flex-col items-center justify-center py-6 transition-colors"
            :class="
              dragOverTarget === 'output'
                ? 'border-sky/60 bg-sky/[0.07] text-sky'
                : 'border-gold-line text-ink-mute hover:border-sky/45 hover:text-sky hover:bg-sky/[0.03]'
            "
          >
            <UploadCloud class="w-7 h-7 mb-1.5" />
            <p class="text-xs font-medium">
              {{ dragOverTarget === "output" ? "松开以上传" : "点击或拖入输出结果图" }}
            </p>
            <p class="text-[10px] mt-0.5 opacity-70">推荐 WebP / PNG / JPG / SVG</p>
          </button>
          <div
            v-else
            class="relative rounded-[3px] overflow-hidden border transition-colors bg-paper w-fit max-w-full"
            :class="
              dragOverTarget === 'output' ? 'border-sky/60 ring-2 ring-sky/20' : 'border-gold-line'
            "
          >
            <img
              :src="outputImage.url"
              alt=""
              class="object-contain block"
              :class="outputIsSvg ? 'h-48 w-auto max-w-full' : 'max-h-48 max-w-full'"
            >
            <button
              type="button"
              @click="clearOutputImage"
              class="absolute top-2 right-2 p-1.5 bg-ink/55 hover:bg-ink/75 rounded-full text-white backdrop-blur-sm transition-colors"
              title="移除"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
            <span
              class="absolute bottom-2 left-2 px-1.5 py-0.5 text-[9px] font-semibold rounded-[2px] bg-ink/55 text-white backdrop-blur-sm"
              >结果图</span
            >
          </div>
        </article>
      </section>
    </div>

    <!-- 底部 -->
    <footer
      class="px-4 sm:px-5 py-3 border-t border-gold-line bg-white/40 shrink-0 flex items-center justify-between gap-3 flex-wrap"
    >
      <div class="flex items-center gap-2 text-[10px] min-w-0 flex-wrap">
        <span
          class="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border transition-colors"
          :class="
            promptCount > 0
              ? 'border-sky/30 bg-sky/[0.07] text-sky'
              : 'border-gold-line bg-white/50 text-ink-mute'
          "
        >
          <Check v-if="promptCount > 0" class="w-3 h-3" />
          <span v-else class="w-3 h-3 grid place-items-center">·</span>
          Prompt
        </span>
        <span
          class="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border transition-colors"
          :class="
            inputImages.length > 0
              ? 'border-sakura/30 bg-sakura/[0.07] text-sakura'
              : 'border-gold-line bg-white/50 text-ink-mute'
          "
        >
          <Check v-if="inputImages.length > 0" class="w-3 h-3" />
          <span v-else class="w-3 h-3 grid place-items-center">·</span>
          参考图{{ inputImages.length ? ` ${inputImages.length}` : "" }}
        </span>
        <span
          class="flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] border transition-colors"
          :class="
            outputImage
              ? 'border-gold/40 bg-gold/[0.08] text-gold'
              : 'border-gold-line bg-white/50 text-ink-mute'
          "
        >
          <Check v-if="outputImage" class="w-3 h-3" />
          <span v-else class="w-3 h-3 grid place-items-center">·</span>
          结果图
        </span>
        <span v-if="error" class="flex items-center gap-1 text-sakura ml-1">
          <CircleAlert class="w-3.5 h-3.5" />
          {{ error }}
        </span>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <button
          type="button"
          @click="emit('cancel')"
          class="px-3 py-2 text-sm text-ink-dim hover:text-ink hover:bg-ink/[0.04] rounded-[2px] transition-colors"
        >
          取消
        </button>
        <button
          type="button"
          @click="submit"
          :disabled="!canSubmit"
          class="px-4 py-2 text-sm font-semibold bg-gold text-white rounded-[2px] hover:bg-gold/85 transition-colors shadow-glass disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
        >
          <div
            v-if="submitting"
            class="animate-spin rounded-full h-3.5 w-3.5 border-2 border-white/30 border-t-white"
          />
          保存结果
        </button>
      </div>
    </footer>
  </div>
</template>
