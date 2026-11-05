<script setup lang="ts">
import {
  Check,
  ChevronRight,
  ClipboardCopy,
  Copy,
  FileText,
  Maximize2,
  Sparkles,
  Trash2,
  X,
} from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { useClipboard } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import ImagePreview from "./ImagePreview.vue";
import OutputImageListModal from "./OutputImageListModal.vue";
import PrePromptManager from "./PrePromptManager.vue";
import type {
  OutputImageListResult,
  PrePrompt,
  PrePromptManagerResult,
  PromptChild,
  PromptImage,
  PromptItem,
} from "./types";

const props = defineProps<{
  child: PromptChild;
  parentItem: PromptItem;
  /** 该结果自己的前置 Prompt content（按 child.pre_prompt_id 查找，与父级独立） */
  prePromptContent?: string;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

// 两个独立 clipboard 实例，各自维护 copied 状态
const { copy: copyCurrent, copied: copiedCurrent } = useClipboard();
const { copy: copyFull, copied: copiedFull } = useClipboard();

// 输出图片是否有变更（用于关闭时通知父组件刷新）
const imageChanged = ref(false);
// 前置 Prompt 是否有变更（用于关闭时通知父组件刷新）
const prePromptChanged = ref(false);

// ===== 前置 Prompt（子结果独立，与父级分开） =====
const prePrompts = ref<PrePrompt[]>([]);
const selectedPrePromptId = ref<string | null>(null);

const selectedPrePrompt = computed(() => {
  if (!selectedPrePromptId.value) return null;
  return prePrompts.value.find((p) => p.id === selectedPrePromptId.value) || null;
});

/** 完整 Prompt：该结果自己的前置 + 当前 Prompt（与父级独立） */
const fullPrompt = computed(() => {
  const pre = selectedPrePrompt.value?.content || "";
  const cur = props.child?.current_prompt || "";
  return pre && cur ? `${pre}\n\n${cur}` : pre || cur;
});

onMounted(async () => {
  await loadPrePrompts();
  selectedPrePromptId.value = props.child?.pre_prompt_id || null;
});

async function loadPrePrompts() {
  try {
    prePrompts.value = ((await apiClient.get("/pre-prompts")) as PrePrompt[]) || [];
  } catch (e) {
    console.error("Failed to load pre-prompts", e);
    prePrompts.value = [];
  }
}

async function savePrePromptSelection() {
  if (!props.parentItem?.id || !props.child?.id) return;
  try {
    await apiClient.put(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`, {
      pre_prompt_id: selectedPrePromptId.value,
    });
    prePromptChanged.value = true;
  } catch (e) {
    console.error("Failed to save pre-prompt selection", e);
  }
}

async function openPrePromptManager() {
  const result = (await useFunctionComponent({
    component: PrePromptManager,
    props: { selectedPrePromptId: selectedPrePromptId.value },
  })) as PrePromptManagerResult | null;
  if (result) {
    selectedPrePromptId.value = result.selectedId ?? null;
    if (props.child) props.child.pre_prompt_id = result.selectedId;
    if (result.prePrompts) {
      prePrompts.value = result.prePrompts;
    }
    await savePrePromptSelection();
  }
}

function clearPrePrompt() {
  selectedPrePromptId.value = null;
  if (props.child) props.child.pre_prompt_id = null;
  savePrePromptSelection();
}

/** 复制当前 Prompt（不含前置） */
function copyCurrentPrompt() {
  copyCurrent(props.child?.current_prompt || "");
}

/** 完整复制：前置 + 当前 Prompt */
function copyFullPrompt() {
  copyFull(fullPrompt.value);
}

function getImages(target: PromptItem | null | undefined, type: "input" | "output"): PromptImage[] {
  if (!target?.images) return [];
  return target.images.filter((img) => img.image_type === type);
}

function getChildCoverImage(child: PromptChild | null): PromptImage | null {
  if (!child?.images?.length) return null;
  const output = child.images.find((img) => img.image_type === "output");
  if (output) return output;
  const input = child.images.find((img) => img.image_type === "input");
  if (input) return input;
  return child.images[0];
}

const coverImage = computed(() => getChildCoverImage(props.child));

const outputImages = computed(() => getImages(props.child, "output"));
const inputImages = computed(() => getImages(props.child, "input"));

/** 打开输出图片列表弹窗（新增/删除输出） */
async function openOutputList() {
  const result = (await useFunctionComponent({
    component: OutputImageListModal,
    props: { child: props.child },
  })) as OutputImageListResult | null;
  if (result?.changed) {
    // 更新 child.images 中的 output 部分（保留 input）
    const inputImgs = getImages(props.child, "input");
    props.child.images = [...inputImgs, ...(result.outputImages || [])];
    imageChanged.value = true;
  }
}

/** 关闭弹窗：若有变更则通知父组件刷新 */
function handleClose() {
  if (imageChanged.value || prePromptChanged.value) {
    confirm({ refresh: true });
  } else {
    close(undefined);
  }
}

function decodeHtmlEntities(raw: string): string {
  const textarea = document.createElement("textarea");
  textarea.innerHTML = raw;
  return textarea.value;
}

const decodedPrompt = computed(() => decodeHtmlEntities(props.child.current_prompt || ""));

async function deleteChild() {
  if (!props.parentItem?.id) return;
  const ok = await useConfirm({
    title: "删除结果",
    message: "确定删除这个结果吗？此操作不可撤销。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`);
    confirm({ deleted: true });
  } catch (e) {
    console.error("Failed to delete child", e);
  }
}

function overwriteCurrentPrompt() {
  if (!props.child.current_prompt) {
    alert("该结果没有 Prompt");
    return;
  }
  confirm({ overwrite: true });
}

function forkFromChild() {
  confirm({ forkFrom: props.child });
}

/** 多图预览：从第 index 张开始，可左右循环切换 */
function openImagePreview(urls: string[], index: number) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls, initialIndex: index },
  });
}

function openInputPreview(index: number) {
  openImagePreview(
    inputImages.value.map((i) => i.cos_url),
    index,
  );
}

/** 预览背景图：从第一张输出图开始（无输出时回退到参考图） */
function openCoverPreview() {
  if (outputImages.value.length) {
    openImagePreview(
      outputImages.value.map((i) => i.cos_url),
      0,
    );
  } else if (inputImages.value.length) {
    openImagePreview(
      inputImages.value.map((i) => i.cos_url),
      0,
    );
  }
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in"
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-4xl h-[80vh] max-h-[90vh] bg-white dark:bg-[#0b1020] rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden relative"
    >
      <!-- 关闭按钮：右上角 -->
      <button
        type="button"
        @click="handleClose"
        class="absolute top-4 right-4 z-30 p-2 rounded-full bg-black/20 dark:bg-white/10 hover:bg-black/30 dark:hover:bg-white/20 text-gray-800 dark:text-white transition-colors"
      >
        <X class="w-5 h-5" />
      </button>

      <!-- 上半部分：左侧 75% 图片，右侧只放 Prompt -->
      <div class="flex-1 relative min-h-0 overflow-hidden">
        <!-- 左侧图片，右侧渐变淡出 -->
        <img
          v-if="coverImage"
          :src="coverImage?.cos_url"
          alt=""
          class="absolute inset-y-0 left-0 w-[75%] h-full object-cover [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
        >
        <div
          v-else
          class="absolute inset-y-0 left-0 w-[75%] bg-gradient-to-br from-purple-400 to-blue-500 [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
        ></div>
        <!-- 背景图右下角查看按钮（背景图即第一张输出图，可左右切换全部输出） -->
        <button
          v-if="coverImage"
          type="button"
          @click="openCoverPreview"
          class="absolute bottom-4 right-[52%] z-20 p-2 rounded-full bg-black/40 hover:bg-black/60 text-white backdrop-blur-md transition-colors"
          title="查看背景图"
        >
          <Maximize2 class="w-4 h-4" />
        </button>

        <!-- 右侧：只放 Prompt -->
        <div
          class="absolute inset-y-0 right-0 w-[48%] bg-gradient-to-r from-white/30 dark:from-[#0b1020]/30 to-white/90 dark:to-[#0b1020]/90 backdrop-blur-md p-8 pl-12 shadow-2xl flex flex-col"
        >
          <div v-if="child.current_prompt" class="flex flex-col min-h-0 flex-1">
            <div class="flex items-center justify-between mb-2 shrink-0 pr-10">
              <div class="text-[10px] text-gray-400 font-semibold uppercase tracking-wider">
                Prompt
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  @click="copyCurrentPrompt"
                  class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-md transition-colors"
                >
                  <Check v-if="copiedCurrent" class="w-3 h-3" />
                  <Copy v-else class="w-3 h-3" />
                  {{ copiedCurrent ? "已复制" : "复制" }}
                </button>
                <button
                  type="button"
                  @click="copyFullPrompt"
                  class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-500/20 rounded-md transition-colors"
                  title="完整复制：该结果的前置 Prompt + 当前 Prompt"
                >
                  <Check v-if="copiedFull" class="w-3 h-3" />
                  <Copy v-else class="w-3 h-3" />
                  {{ copiedFull ? "已复制" : "完整复制" }}
                </button>
              </div>
            </div>
            <pre
              v-text="decodedPrompt"
              class="text-sm text-gray-700 dark:text-gray-300 font-mono whitespace-pre-wrap leading-relaxed bg-gray-100/50 dark:bg-black/30 rounded-xl p-4 overflow-y-auto custom-scrollbar break-words flex-1 min-h-0"
            ></pre>
          </div>
          <div v-else class="flex-1 flex items-center justify-center text-sm text-gray-400">
            该结果没有 Prompt
          </div>
        </div>
      </div>

      <!-- 底部长条：左侧输入参考图 + 输出图片入口（共四格），右侧功能操作区 -->
      <div
        class="h-40 shrink-0 bg-white/90 dark:bg-[#0b1020]/90 backdrop-blur-xl border-t border-gray-200/50 dark:border-white/10 flex"
      >
        <!-- 左侧图片区：参考图 + 输出入口，四个 24x24 格子 -->
        <div
          class="flex-1 min-w-0 flex items-center gap-3 px-6 py-4 overflow-x-auto custom-scrollbar"
        >
          <!-- 输入参考图：标签用正常文档流，避免被 overflow 裁切 -->
          <div v-if="inputImages.length" class="flex flex-col gap-1 shrink-0">
            <span
              class="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-gray-400 rounded backdrop-blur-sm w-fit"
              >{{ inputImages.length }}
              张参考图</span
            >
            <div class="flex gap-3">
              <button
                v-for="(img, idx) in inputImages"
                :key="img.id"
                type="button"
                @click="openInputPreview(idx)"
                class="w-24 h-24 rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all"
              >
                <img :src="img.cos_url" alt="" class="w-full h-full object-cover">
              </button>
            </div>
          </div>

          <!-- 输出图片入口（只要有输出图就显示）：结构与参考图一致（标签在上，图片在下） -->
          <div v-if="outputImages.length >= 1" class="flex flex-col gap-1 shrink-0">
            <span
              class="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider bg-gray-100 dark:bg-white/10 text-gray-500 dark:text-gray-400 rounded backdrop-blur-sm w-fit"
              >{{ outputImages.length }}
              张输出</span
            >
            <div class="flex gap-3">
              <button
                type="button"
                @click="openOutputList"
                class="relative w-24 h-24 rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all shrink-0 group"
                title="查看/管理全部输出图片"
              >
                <img :src="outputImages[0].cos_url" alt="" class="w-full h-full object-cover">
              </button>
            </div>
          </div>

          <div
            v-if="!inputImages.length && outputImages.length === 0"
            class="flex items-center justify-center w-full h-full text-sm text-gray-400"
          >
            暂无参考图
          </div>
        </div>

        <!-- 右侧操作区 -->
        <div
          class="w-96 shrink-0 border-l border-gray-200/50 dark:border-white/10 px-6 py-4 flex flex-col gap-3 overflow-y-auto custom-scrollbar"
        >
          <!-- 功能区：左侧垂直三按钮 + 右侧前置 Prompt 选择（含时间） -->
          <div class="flex items-stretch gap-3 flex-1 min-h-0">
            <!-- 左侧：三个垂直按钮 -->
            <div class="flex flex-col gap-2 w-24 shrink-0">
              <button
                v-if="child.current_prompt"
                type="button"
                @click="overwriteCurrentPrompt"
                class="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-sm font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 rounded-lg transition-colors"
                title="覆盖到当前 prompt"
              >
                <ClipboardCopy class="w-4 h-4" />
                覆盖
              </button>
              <button
                v-if="child.current_prompt"
                type="button"
                @click="forkFromChild"
                class="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-sm font-medium bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 rounded-lg transition-colors"
                title="基于此 prompt 迭代"
              >
                <Sparkles class="w-4 h-4" />
                迭代
              </button>
              <button
                type="button"
                @click="deleteChild"
                class="flex-1 flex items-center justify-center gap-1.5 px-2 py-2 text-sm font-medium bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 rounded-lg transition-colors"
                title="删除"
              >
                <Trash2 class="w-4 h-4" />
                删除
              </button>
            </div>

            <!-- 右侧：时间 + 前置 Prompt 选择（子结果独立，与父级分开） -->
            <div class="flex-1 flex flex-col gap-2 min-w-0">
              <!-- 时间 -->
              <div class="text-[10px] text-gray-400 dark:text-gray-500 text-right shrink-0">
                {{ new Date(child.created_at).toLocaleString() }}
              </div>
              <!-- 前置 Prompt 选择卡片：内容自适应高度，不撑满 -->
              <button
                type="button"
                @click="openPrePromptManager"
                class="flex flex-col gap-1 p-3 bg-gray-50 dark:bg-black/20 border border-gray-200/50 dark:border-white/10 hover:border-blue-400 dark:hover:border-blue-500/50 hover:ring-2 hover:ring-blue-500/30 rounded-lg transition-all text-left shrink-0"
                title="选择该结果自己的前置 Prompt"
              >
                <div class="flex items-center gap-1.5">
                  <FileText class="w-3.5 h-3.5 text-blue-500" />
                  <span
                    class="text-[10px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400"
                    >前置 Prompt</span
                  >
                  <ChevronRight class="w-3 h-3 text-gray-400 ml-auto" />
                </div>
                <div
                  class="text-sm font-medium truncate w-full"
                  :class="selectedPrePrompt ? 'text-gray-800 dark:text-gray-100' : 'text-gray-400'"
                >
                  {{ selectedPrePrompt?.title || "点击选择" }}
                </div>
                <div v-if="selectedPrePrompt" class="flex items-center justify-between w-full">
                  <span class="text-[10px] text-gray-400 dark:text-gray-500 truncate flex-1 mr-2">
                    {{ selectedPrePrompt.content }}
                  </span>
                  <button
                    type="button"
                    @click.stop="clearPrePrompt"
                    class="text-[10px] text-gray-400 hover:text-red-500 transition-colors shrink-0"
                    title="清除前置 Prompt"
                  >
                    清除
                  </button>
                </div>
              </button>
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
