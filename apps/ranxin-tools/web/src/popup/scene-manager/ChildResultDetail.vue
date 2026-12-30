<script setup lang="ts">
import { Check, Copy, GripVertical, Plus, Tag, Trash2, UploadCloud, X } from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { useClipboard } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import ImageClipboardImport from "@/components/ImageClipboardImport.vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { useImageUpload } from "@/composables/useImageUpload";
import ImagePreview from "./ImagePreview.vue";
import PrePromptManager from "./PrePromptManager.vue";
import type {
  NewPromptImage,
  PrePromptManagerResult,
  PromptChild,
  PromptImage,
  PromptItem,
  PromptTag,
} from "./types";

const props = defineProps<{
  child: PromptChild;
  parentItem: PromptItem;
  /** 该结果自带的前置 Prompt 文本（与父级独立） */
  prePromptContent?: string;
  /** local=true 时遮罩只覆盖宿主 app 窗口，false 时全屏（legacy 路由默认） */
  local?: boolean;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

// 两个独立 clipboard 实例，各自维护 copied 状态
const { copy: copyCurrent, copied: copiedCurrent } = useClipboard();
const { copy: copyFull, copied: copiedFull } = useClipboard();

// 右侧面板的切换页签：默认展示输出结果
type TabId = "output" | "prompt" | "pre";
const TABS: { id: TabId; label: string }[] = [
  { id: "output", label: "输出结果" },
  { id: "prompt", label: "Prompt" },
  { id: "pre", label: "前置" },
];
const activeTab = ref<TabId>("output");

// 前置 Prompt 是否有变更（用于关闭时通知父组件刷新）
const prePromptChanged = ref(false);
// 图片标签是否有变更
const tagsChanged = ref(false);
// 输出图片新增/删除/排序是否有变更
const imagesChanged = ref(false);

// ===== 前置 Prompt（结果独立文本字段，与父级分开） =====
const prePromptDraft = ref(props.child?.pre_prompt || props.prePromptContent || "");

/** 完整 Prompt：该结果自己的前置 + 当前 Prompt（与父级独立） */
const fullPrompt = computed(() => {
  const pre = prePromptDraft.value || "";
  const cur = props.child?.current_prompt || "";
  return pre && cur ? `${pre}\n\n${cur}` : pre || cur;
});

/** 复制当前 Prompt（不含前置） */
function copyCurrentPrompt() {
  copyCurrent(props.child?.current_prompt || "");
}

/** 完整复制：前置 + 当前 Prompt */
function copyFullPrompt() {
  copyFull(fullPrompt.value);
}

/** 保存该结果自己的前置 Prompt 文本 */
async function savePrePrompt() {
  if (!props.parentItem?.id || !props.child?.id) return;
  try {
    await apiClient.put(`/prompt-items/${props.parentItem.id}/results/${props.child.id}`, {
      pre_prompt: prePromptDraft.value,
    });
    props.child.pre_prompt = prePromptDraft.value;
    prePromptChanged.value = true;
  } catch (e) {
    console.error("Failed to save pre-prompt", e);
  }
}

/** 从库中选择前置：只覆盖当前文本，点保存时写入该结果 */
async function openPrePromptManager() {
  const result = (await useFunctionComponent({
    component: PrePromptManager,
    props: { mode: "pick", selectedPrePromptId: null },
  })) as PrePromptManagerResult | null;
  if (!result) return;
  if (!result.selectedId) {
    prePromptDraft.value = "";
    return;
  }
  const picked = result.prePrompts?.find((p) => p.id === result.selectedId);
  if (picked) prePromptDraft.value = picked.content;
}

function clearPrePrompt() {
  prePromptDraft.value = "";
}

// ===== 图片：本地列表，支持新增、删除、拖拽排序 =====
const images = ref<PromptImage[]>([...(props.child?.images || [])]);
const outputImages = computed(() => images.value.filter((img) => img.image_type === "output"));
const inputImages = computed(() => images.value.filter((img) => img.image_type === "input"));
// 背景图：优先第一张输出图，其次参考图
const coverImage = computed(
  () => outputImages.value[0] || inputImages.value[0] || images.value[0] || null,
);

const UPLOAD_OPTS = { app: "ranxin-tools", tool: "scene-manager" };
const { uploadImage } = useImageUpload();

const fileInputRef = ref<HTMLInputElement | null>(null);
const uploading = ref(false);
const dragOver = ref(false);

const nextSortOrder = computed(() => {
  if (outputImages.value.length === 0) return 0;
  return Math.max(...outputImages.value.map((img) => img.sort_order || 0)) + 1;
});

/** 点开大图：预览全部输出图，从点击的那张开始，可左右循环切换 */
function openImagePreview(index: number) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls: outputImages.value.map((img) => img.cos_url), initialIndex: index },
  });
}

/** 参考图同样支持全屏预览与左右切换 */
function openInputPreview(index: number) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls: inputImages.value.map((img) => img.cos_url), initialIndex: index },
  });
}

function handleFileSelect(e: Event) {
  const target = e.target as HTMLInputElement;
  const files = Array.from(target.files || []).filter((f) => f.type.startsWith("image/"));
  if (files.length > 0) {
    uploadAndRegister(files);
  }
  target.value = "";
}

async function onDrop(e: DragEvent) {
  if (draggingIdx.value !== null) return;
  e.preventDefault();
  dragOver.value = false;
  const files = await extractImagesFromDrop(e);
  if (files.length > 0) {
    await uploadAndRegister(files);
  }
}

function onDragOver(e: DragEvent) {
  if (draggingIdx.value !== null) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragOver.value = true;
}

function onDragLeave() {
  dragOver.value = false;
}

/** 上传多张图片并注册为 output */
async function uploadAndRegister(files: File[]) {
  if (!props.child?.id || uploading.value || !files.length) return;
  uploading.value = true;
  try {
    const toRegister: NewPromptImage[] = [];
    let sortOrder = nextSortOrder.value;
    for (const file of files) {
      const uploaded = await uploadImage(file, UPLOAD_OPTS);
      toRegister.push({
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        image_type: "output",
        sort_order: sortOrder++,
        content_hash: uploaded.content_hash,
      });
    }
    const inserted = (await apiClient.post(
      `/prompt-items/${props.child.id}/images`,
      toRegister,
    )) as PromptImage[];
    images.value.push(...inserted);
    imagesChanged.value = true;
  } catch (e) {
    console.error("Failed to upload output images", e);
    alert("上传失败，请重试");
  } finally {
    uploading.value = false;
  }
}

/** 删除单张输出图片 */
async function deleteOutputImage(img: PromptImage) {
  if (!props.child?.id || !img?.id) return;
  const ok = await useConfirm({
    title: "删除输出图片",
    message: "确定删除这张输出图片吗？此操作不可撤销。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-items/${props.child.id}/images/${img.id}`);
    const idx = images.value.findIndex((i) => i.id === img.id);
    if (idx >= 0) images.value.splice(idx, 1);
    if (tagPickerImageId.value === img.id) tagPickerImageId.value = null;
    imagesChanged.value = true;
  } catch (e) {
    console.error("Failed to delete output image", e);
    alert("删除失败，请重试");
  }
}

// ===== 缩略图拖拽排序 =====
const draggingIdx = ref<number | null>(null);
// 拖动开始时的顺序快照：dragend 时对比，真正变化才持久化
const dragStartIds = ref<string[]>([]);

function onCardDragStart(e: DragEvent, idx: number) {
  draggingIdx.value = idx;
  dragStartIds.value = outputImages.value.map((img) => img.id);
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
  }
}

function onCardDragOver(e: DragEvent, idx: number) {
  if (draggingIdx.value === null) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  if (draggingIdx.value === idx) return;
  const arr = images.value;
  const moving = outputImages.value[draggingIdx.value];
  if (!moving) return;
  const target = outputImages.value[idx];
  if (!target) return;
  const fromIndex = arr.findIndex((img) => img.id === moving.id);
  const toIndex = arr.findIndex((img) => img.id === target.id);
  if (fromIndex < 0 || toIndex < 0) return;
  arr.splice(fromIndex, 1);
  arr.splice(toIndex, 0, moving);
  draggingIdx.value = idx;
}

function onCardDrop(e: DragEvent) {
  if (draggingIdx.value === null) return;
  e.preventDefault();
  e.stopPropagation();
}

function onCardDragEnd() {
  if (draggingIdx.value !== null) {
    draggingIdx.value = null;
    const currentIds = outputImages.value.map((img) => img.id).join(",");
    if (currentIds !== dragStartIds.value.join(",")) {
      persistOrder();
    }
  }
}

/** 拖拽排序后：本地重写 sort_order 并持久化到后端 */
async function persistOrder() {
  if (!props.child?.id) return;
  outputImages.value.forEach((img, i) => {
    img.sort_order = i;
  });
  imagesChanged.value = true;
  try {
    await apiClient.put(`/prompt-items/${props.child.id}/images/reorder`, {
      image_ids: outputImages.value.map((img) => img.id),
    });
  } catch (e) {
    console.error("Failed to persist image order", e);
    alert("保存排序失败，请重试");
  }
}

// ===== 标签：独立维护，贴到单张输出图 =====
const allTags = ref<PromptTag[]>([]);
// 当前展开标签选择器的图片 id
const tagPickerImageId = ref<string | null>(null);
const tagPickerImage = computed(
  () => images.value.find((img) => img.id === tagPickerImageId.value) || null,
);

onMounted(async () => {
  await loadTags();
});

async function loadTags() {
  try {
    allTags.value = ((await apiClient.get("/prompt-tags")) as PromptTag[]) || [];
  } catch (e) {
    console.error("Failed to load tags", e);
  }
}

function isTagSelected(img: PromptImage, tagId: string): boolean {
  return (img.tags || []).some((t) => t.id === tagId);
}

function openTagPicker(img: PromptImage) {
  tagPickerImageId.value = tagPickerImageId.value === img.id ? null : img.id;
}

/** 切换单张图片的某个标签：整组标签一起提交，返回最新标签列表 */
async function toggleTag(img: PromptImage, tag: PromptTag) {
  if (!img?.id) return;
  const currentIds = (img.tags || []).map((t) => t.id);
  const nextIds = currentIds.includes(tag.id)
    ? currentIds.filter((id) => id !== tag.id)
    : [...currentIds, tag.id];
  try {
    const updated = (await apiClient.put(`/prompt-tags/images/${img.id}/tags`, {
      tag_ids: nextIds,
    })) as PromptTag[];
    img.tags = updated;
    tagsChanged.value = true;
  } catch (e) {
    console.error("Failed to update image tags", e);
    alert("保存标签失败，请重试");
  }
}

/** 关闭弹窗：若有变更则通知父组件刷新 */
function handleClose() {
  if (prePromptChanged.value || tagsChanged.value || imagesChanged.value) {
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
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    :class="
      props.local
        ? 'pointer-events-auto absolute inset-0 z-20 flex items-center justify-center overflow-auto bg-ink/30 p-4 backdrop-blur-sm'
        : 'fixed inset-0 z-50 bg-ink/30 backdrop-blur-md flex items-center justify-center p-6 animate-fade-in'
    "
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-4xl bg-[rgba(253,250,244,0.95)] rounded-[3px] shadow-dialog border border-gold-line flex flex-col overflow-hidden relative"
      :class="props.local ? 'h-full max-h-full' : 'h-[92vh] max-h-[92vh] animate-slide-up'"
    >
      <!-- 关闭按钮：右上角 -->
      <button
        type="button"
        @click="handleClose"
        class="absolute top-4 right-4 z-30 p-2 rounded-full bg-ink/55 hover:bg-ink/70 text-white transition-colors"
      >
        <X class="w-5 h-5" />
      </button>

      <!-- 主视图（样式保持不变）：左侧图片，右侧面板 -->
      <div
        class="flex-1 relative overflow-hidden"
        :class="props.local ? 'min-h-0' : 'min-h-[44vh]'"
      >
        <img
          v-if="coverImage"
          :src="coverImage?.cos_url"
          alt=""
          class="absolute inset-y-0 left-0 w-[75%] h-full object-cover [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
        >
        <div
          v-else
          class="absolute inset-y-0 left-0 w-[75%] bg-gradient-to-br from-sakura/70 to-sky/70 [mask-image:linear-gradient(to_right,black_0%,black_55%,transparent_100%)]"
        ></div>

        <!-- 右侧面板：输出结果 / Prompt / 前置 切换 -->
        <div
          class="absolute inset-y-0 right-0 w-[48%] bg-gradient-to-r from-paper/60 to-paper-soft/95 backdrop-blur-sm p-5 pl-8 shadow-dialog flex flex-col"
        >
          <!-- 标题行的 switch：默认输出结果 -->
          <div class="flex items-center justify-between gap-2 mb-3 shrink-0 pr-10">
            <div class="flex items-center gap-0.5 bg-ink/[0.05] rounded-[3px] p-0.5">
              <button
                v-for="tab in TABS"
                :key="tab.id"
                type="button"
                @click="activeTab = tab.id"
                class="px-2.5 py-1 text-[10px] font-semibold rounded-[2px] transition-colors"
                :class="
                  activeTab === tab.id
                    ? 'bg-gold text-white shadow-sm'
                    : 'text-ink-dim hover:text-ink'
                "
              >
                {{ tab.label }}
              </button>
            </div>

            <!-- Prompt 页签的复制操作 -->
            <div
              v-if="activeTab === 'prompt' && child.current_prompt"
              class="flex items-center gap-1.5"
            >
              <button
                type="button"
                @click="copyCurrentPrompt"
                class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
              >
                <Check v-if="copiedCurrent" class="w-3 h-3" />
                <Copy v-else class="w-3 h-3" />
                {{ copiedCurrent ? "已复制" : "复制" }}
              </button>
              <button
                type="button"
                @click="copyFullPrompt"
                class="flex items-center gap-1 px-2 py-1 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
                title="完整复制：该结果的前置 Prompt + 当前 Prompt"
              >
                <Check v-if="copiedFull" class="w-3 h-3" />
                <Copy v-else class="w-3 h-3" />
                {{ copiedFull ? "已复制" : "完整复制" }}
              </button>
            </div>
          </div>

          <!-- 输出结果：图片网格（新增 / 拖动排序 / 标签 / 点击放大） -->
          <section
            v-if="activeTab === 'output'"
            aria-label="输出结果"
            class="flex-1 min-h-0 flex flex-col"
            @dragover="onDragOver"
            @dragleave="onDragLeave"
            @drop="onDrop"
          >
            <!-- 标签选择面板 -->
            <div
              v-if="tagPickerImage"
              class="shrink-0 mb-2 rounded-[3px] border border-gold-line bg-white/80 backdrop-blur-md p-2"
            >
              <div class="flex items-center justify-between gap-2 mb-1.5">
                <span
                  class="text-[10px] font-semibold uppercase tracking-wider text-ink-dim truncate"
                >
                  标签 · {{ tagPickerImage.filename || "输出图片" }}
                </span>
                <button
                  type="button"
                  @click="tagPickerImageId = null"
                  class="text-ink-mute hover:text-ink transition-colors"
                >
                  <X class="w-3 h-3" />
                </button>
              </div>
              <div
                v-if="allTags.length"
                class="flex flex-wrap gap-1 max-h-20 overflow-y-auto custom-scrollbar"
              >
                <button
                  v-for="tag in allTags"
                  :key="tag.id"
                  type="button"
                  @click="toggleTag(tagPickerImage, tag)"
                  class="px-2 py-0.5 text-[10px] font-medium rounded-[2px] border transition-colors"
                  :class="
                    isTagSelected(tagPickerImage, tag.id)
                      ? 'bg-gold text-white border-gold'
                      : 'bg-white/70 text-ink-dim border-gold-line hover:border-gold/40'
                  "
                >
                  {{ tag.name }}
                </button>
              </div>
              <div v-else class="text-[10px] text-ink-mute">
                还没有标签，请先在首页「标签管理」中创建
              </div>
            </div>

            <ImageClipboardImport
              class="mb-2"
              :disabled="uploading || draggingIdx !== null"
              @files="uploadAndRegister"
            />
            <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar pr-1">
              <div class="flex flex-wrap items-start gap-2">
                <input
                  type="file"
                  ref="fileInputRef"
                  class="hidden"
                  accept="image/*"
                  multiple
                  @change="handleFileSelect"
                >
                <!-- 新增入口：点击或拖入图片 -->
                <button
                  type="button"
                  @click="fileInputRef?.click()"
                  class="w-20 h-20 shrink-0 rounded-[3px] border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-colors"
                  :class="
                    dragOver
                      ? 'border-gold/60 text-gold bg-gold/10'
                      : 'border-gold-line text-ink-mute hover:border-gold/50 hover:text-gold'
                  "
                >
                  <div
                    v-if="uploading"
                    class="animate-spin rounded-full h-5 w-5 border-2 border-gold/30 border-t-gold"
                  />
                  <template v-else>
                    <UploadCloud class="w-5 h-5" />
                    <span class="text-[10px]">{{ dragOver ? "松开上传" : "新增" }}</span>
                  </template>
                </button>

                <!-- 输出缩略图：拖动排序、点击放大、hover 删除；标签显示在左上角 -->
                <article
                  v-for="(img, idx) in outputImages"
                  :key="img.id"
                  draggable="true"
                  @dragstart="onCardDragStart($event, idx)"
                  @dragover="onCardDragOver($event, idx)"
                  @drop="onCardDrop($event)"
                  @dragend="onCardDragEnd"
                  @click="openImagePreview(idx)"
                  @keydown.self.enter="openImagePreview(idx)"
                  @keydown.self.space.prevent="openImagePreview(idx)"
                  class="w-20 h-20 shrink-0 relative rounded-[3px] overflow-hidden cursor-pointer transition-all group"
                  :class="
                    draggingIdx === idx
                      ? 'opacity-50 border-2 border-dashed border-gold/50 scale-95 z-10'
                      : tagPickerImageId === img.id
                        ? 'border border-gold ring-2 ring-gold/30'
                        : 'border border-gold-line hover:ring-2 hover:ring-gold/30'
                  "
                >
                  <img
                    :src="img.cos_url"
                    alt=""
                    loading="lazy"
                    class="w-full h-full object-cover"
                    draggable="false"
                  >
                  <!-- 标签：显示在图片左上角，点击可修改 -->
                  <div class="absolute top-1 left-1 right-5 flex flex-wrap items-start gap-0.5">
                    <button
                      v-for="tag in (img.tags || []).slice(0, 2)"
                      :key="tag.id"
                      type="button"
                      @click.stop="openTagPicker(img)"
                      class="max-w-[46px] truncate px-1 py-0.5 text-[8px] leading-none font-semibold bg-gold/90 text-white hover:bg-gold rounded-[2px] backdrop-blur-sm"
                      :title="`修改标签：${tag.name}`"
                    >
                      {{ tag.name }}
                    </button>
                    <button
                      type="button"
                      @click.stop="openTagPicker(img)"
                      class="flex items-center gap-0.5 px-1 py-0.5 text-[8px] leading-none font-semibold rounded-[2px] backdrop-blur-sm transition-colors"
                      :class="
                        img.tags?.length
                          ? 'bg-ink/55 text-white hover:bg-ink/75'
                          : 'bg-ink/55 text-white/80 hover:bg-ink/75 hover:text-white'
                      "
                      :title="img.tags?.length ? '修改标签' : '添加标签'"
                    >
                      <Tag class="w-2.5 h-2.5" />
                      <span v-if="(img.tags?.length || 0) > 2"
                        >+{{ (img.tags?.length || 0) - 2 }}</span
                      >
                    </button>
                  </div>

                  <!-- 第一张标记：详情页背景 -->
                  <span
                    v-if="idx === 0"
                    class="absolute bottom-1 left-1 px-1 py-0.5 text-[8px] font-semibold bg-gold text-white rounded-[2px] backdrop-blur-sm pointer-events-none"
                  >
                    背景
                  </span>

                  <!-- 拖拽把手：hover 时出现 -->
                  <div
                    class="absolute right-1 bottom-1 p-1 bg-ink/55 rounded-[2px] text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical class="w-3 h-3 pointer-events-none" />
                  </div>

                  <!-- 删除按钮 -->
                  <button
                    type="button"
                    @click.stop="deleteOutputImage(img)"
                    class="absolute top-1 right-1 p-1 bg-rose-600 hover:bg-rose-700 rounded-full text-white opacity-0 group-hover:opacity-100 transition-colors"
                    title="删除"
                  >
                    <Trash2 class="w-2.5 h-2.5" />
                  </button>
                </article>
              </div>

              <div
                v-if="outputImages.length === 0 && !uploading"
                class="flex items-center text-sm text-ink-mute py-8"
              >
                暂无输出图片，可选文件、拖入或粘贴图片
              </div>
            </div>
          </section>

          <!-- Prompt 显示 -->
          <div v-else-if="activeTab === 'prompt'" class="flex-1 min-h-0 flex flex-col">
            <pre
              v-if="child.current_prompt"
              v-text="decodedPrompt"
              class="text-sm text-ink font-mono whitespace-pre-wrap leading-relaxed bg-white/60 rounded-[3px] p-4 overflow-y-auto custom-scrollbar break-words flex-1 min-h-0"
            ></pre>
            <div v-else class="flex-1 flex items-center justify-center text-sm text-ink-mute">
              该结果没有 Prompt
            </div>
          </div>

          <!-- 前置 Prompt 编辑 -->
          <div v-else class="flex-1 min-h-0 flex flex-col gap-2">
            <div class="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                @click="openPrePromptManager"
                class="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
              >
                <Plus class="w-3 h-3" />
                选择
              </button>
              <button
                v-if="prePromptDraft"
                type="button"
                @click="clearPrePrompt"
                class="px-1.5 py-0.5 text-[10px] text-ink-mute hover:text-rose-700 transition-colors"
              >
                清除
              </button>
              <button
                type="button"
                @click="savePrePrompt"
                class="px-1.5 py-0.5 text-[10px] font-semibold bg-green-500/10 text-emerald-700 hover:bg-green-500/20 rounded-[2px] transition-colors"
              >
                保存
              </button>
            </div>
            <textarea
              v-model="prePromptDraft"
              placeholder="选择库中的前置会覆盖这里的内容..."
              class="w-full flex-1 min-h-0 px-2 py-1.5 bg-white/70 border border-gold-line rounded-[2px] text-xs text-ink font-mono leading-relaxed focus:border-gold focus:outline-none resize-none"
            ></textarea>
          </div>
        </div>
      </div>

      <!-- 底部：参考图（可点击放大）+ 时间 / 删除 -->
      <div class="shrink-0 border-t border-gold-line flex items-center gap-3 px-6 py-3">
        <div class="flex-1 min-w-0 flex items-center gap-3 overflow-x-auto custom-scrollbar">
          <div v-if="inputImages.length" class="flex items-center gap-3 shrink-0">
            <span
              class="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider bg-ink/[0.04] text-ink-mute rounded-[2px] backdrop-blur-sm w-fit"
              >{{ inputImages.length }}
              张参考图</span
            >
            <div class="flex gap-3">
              <button
                v-for="(img, idx) in inputImages"
                :key="img.id"
                type="button"
                @click="openInputPreview(idx)"
                class="w-20 h-20 shrink-0 rounded-[3px] overflow-hidden border border-gold-line cursor-zoom-in transition-all hover:ring-2 hover:ring-gold/30"
                title="点击查看大图"
              >
                <img :src="img.cos_url" alt="" class="w-full h-full object-cover" draggable="false">
              </button>
            </div>
          </div>
          <div v-else class="flex items-center text-sm text-ink-mute py-6">暂无参考图</div>
        </div>

        <div class="shrink-0 flex items-center gap-3 border-l border-gold-line pl-4">
          <span class="text-[10px] text-ink-mute whitespace-nowrap">
            {{ new Date(child.created_at).toLocaleString() }}
          </span>
          <button
            type="button"
            @click="deleteChild"
            class="flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-rose-500/10 text-rose-700 hover:bg-rose-500/15 rounded-[3px] transition-colors"
            title="删除该结果"
          >
            <Trash2 class="w-3.5 h-3.5" />
            删除
          </button>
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
