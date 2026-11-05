<script setup lang="ts">
import { GripVertical, Trash2, UploadCloud, X } from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, ref } from "vue";
import ImageCopyButton from "@/components/ImageCopyButton.vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { useImageUpload } from "@/composables/useImageUpload";
import ImagePreview from "./ImagePreview.vue";
import type { NewPromptImage, PromptChild, PromptImage } from "./types";

const props = defineProps<{
  child: PromptChild;
}>();

const visible = usePopupVisible();
const { confirm } = usePopupMethods();
const { uploadImage } = useImageUpload();

const UPLOAD_OPTS = { app: "ranxin-tools", tool: "scene-manager" };

// 本地维护输出图片列表（从 child.images 中 filter output 初始化）
const outputImages = ref<PromptImage[]>(
  (props.child?.images || []).filter((img) => img.image_type === "output"),
);
const changed = ref(false);
const uploading = ref(false);
const fileInputRef = ref<HTMLInputElement | null>(null);
const dragOver = ref(false);

// ===== 卡片拖拽排序（与文件拖入上传互斥） =====
const draggingIdx = ref<number | null>(null);
// 拖动开始时的顺序快照：dragend 时对比，真正变化才持久化
const dragStartIds = ref<string[]>([]);

const nextSortOrder = computed(() => {
  if (outputImages.value.length === 0) return 0;
  return Math.max(...outputImages.value.map((img) => img.sort_order || 0)) + 1;
});

/** 点击放大：预览全部输出图，从点击的那张开始，可左右循环切换 */
function openImagePreview(idx: number) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls: outputImages.value.map((img) => img.cos_url), initialIndex: idx },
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
  // 卡片排序拖动中：不触发上传；状态清空与持久化统一由 dragend 收尾
  // （dragend 在任何释放位置都会触发，是唯一可靠的收尾点，此处不得抢先清空 draggingIdx）
  if (draggingIdx.value !== null) return;
  e.preventDefault();
  dragOver.value = false;
  const files = await extractImagesFromDrop(e);
  if (files.length > 0) {
    await uploadAndRegister(files);
  }
}

function onDragOver(e: DragEvent) {
  // 卡片排序拖动中不进入文件上传逻辑
  if (draggingIdx.value !== null) return;
  // 放行所有外部来源（系统文件 / 剪切板暂存盘 / 参考图库自定义 MIME）：
  // 必须 preventDefault 否则 drop 事件不会触发；与卡片排序的互斥仅靠 draggingIdx 守卫
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragOver.value = true;
}

function onDragLeave() {
  dragOver.value = false;
}

// ===== 卡片拖拽排序（dragover 实时让位，dragend 持久化） =====
function onCardDragStart(e: DragEvent, idx: number) {
  draggingIdx.value = idx;
  // 记录拖动开始时的顺序快照，dragend 对比真正变化才持久化
  dragStartIds.value = outputImages.value.map((img) => img.id);
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    // Firefox 要求 setData 才能正常触发 dragstart
    e.dataTransfer.setData("text/plain", String(idx));
  }
}

function onCardDragOver(e: DragEvent, idx: number) {
  if (draggingIdx.value === null) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  // 实时让位：把拖动中的卡片移动到当前悬停位置，其余卡片即时流动（占位实时可见）
  if (draggingIdx.value === idx) return;
  const arr = outputImages.value;
  const from = draggingIdx.value;
  const [moved] = arr.splice(from, 1);
  if (!moved) return;
  arr.splice(idx, 0, moved);
  draggingIdx.value = idx;
}

function onCardDrop(e: DragEvent) {
  // 重排已在 dragover 实时完成；此处仅拦截，避免冒泡到网格触发文件上传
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
  changed.value = true;
  try {
    await apiClient.put(`/prompt-items/${props.child.id}/images/reorder`, {
      image_ids: outputImages.value.map((img) => img.id),
    });
  } catch (e) {
    console.error("Failed to persist image order", e);
    alert("保存排序失败，请重试");
  }
}

/** 上传多张图片并注册为 output */
async function uploadAndRegister(files: File[]) {
  if (!props.child?.id) return;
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
    outputImages.value.push(...inserted);
    changed.value = true;
  } catch (e) {
    console.error("Failed to upload output images", e);
    alert("上传失败，请重试");
  } finally {
    uploading.value = false;
  }
}

/** 删除单张输出图片 */
async function deleteImage(img: PromptImage) {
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
    const idx = outputImages.value.findIndex((i) => i.id === img.id);
    if (idx >= 0) outputImages.value.splice(idx, 1);
    changed.value = true;
  } catch (e) {
    console.error("Failed to delete output image", e);
    alert("删除失败，请重试");
  }
}

function handleClose() {
  confirm({ outputImages: outputImages.value, changed: changed.value });
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-center justify-center p-8 animate-fade-in"
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-4xl max-h-[85vh] bg-white dark:bg-[#0b1020] rounded-2xl shadow-2xl border border-white/20 dark:border-white/10 flex flex-col overflow-hidden"
    >
      <!-- 头部 -->
      <div
        class="flex items-center justify-between px-6 py-4 border-b border-gray-200/50 dark:border-white/10 shrink-0"
      >
        <h5 class="font-bold text-gray-800 dark:text-gray-100 flex items-center gap-2">
          <span class="text-blue-500">输出图片</span>
          <span class="text-xs font-normal text-gray-400">{{ outputImages.length }} 张</span>
          <span
            v-if="outputImages.length > 1"
            class="text-[10px] font-normal text-gray-400 bg-gray-100 dark:bg-white/10 px-1.5 py-0.5 rounded"
            >拖动卡片排序，第一张为详情页背景</span
          >
        </h5>
        <button
          type="button"
          @click="handleClose"
          class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- 主体：网格展示 + 上传（TransitionGroup 使卡片拖拽重排时获得 FLIP 平滑移动动画） -->
      <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
        <TransitionGroup
          tag="div"
          class="grid grid-cols-4 gap-3"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
          @drop="onDrop"
        >
          <!-- 上传入口卡片 -->
          <input
            type="file"
            ref="fileInputRef"
            class="hidden"
            accept="image/*"
            multiple
            @change="handleFileSelect"
          >
          <button
            type="button"
            @click="fileInputRef?.click()"
            class="aspect-square rounded-lg border-2 border-dashed flex flex-col items-center justify-center gap-1 transition-colors"
            :class="
              dragOver
                ? 'border-blue-500 text-blue-500 bg-blue-50 dark:bg-blue-500/10'
                : 'border-blue-200 dark:border-blue-500/30 text-blue-400 hover:border-blue-400 hover:text-blue-500'
            "
          >
            <div
              v-if="uploading"
              class="animate-spin rounded-full h-6 w-6 border-2 border-blue-500/30 border-t-blue-500"
            />
            <template v-else>
              <UploadCloud class="w-6 h-6" />
              <span class="text-[10px]">{{ dragOver ? "松开上传" : "新增输出" }}</span>
            </template>
          </button>

          <!-- 输出图片卡片：可拖拽排序（dragover 实时让位），点击放大（预览全部，从当前张开始），删除按钮单独触发删除 -->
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
            class="relative aspect-square rounded-lg overflow-hidden cursor-pointer transition-all group"
            :class="
              draggingIdx === idx
                ? 'opacity-50 border-2 border-dashed border-blue-400 scale-95 z-10'
                : 'border border-gray-200/50 dark:border-white/10 hover:ring-2 hover:ring-blue-500'
            "
          >
            <img :src="img.cos_url" alt="" class="w-full h-full object-cover" draggable="false">
            <ImageCopyButton :src="img.cos_url" compact class="absolute bottom-1 right-1" />
            <!-- 第一张标记：详情页背景 -->
            <span
              v-if="idx === 0"
              class="absolute top-1 left-1 px-1.5 py-0.5 text-[9px] font-semibold bg-blue-500/80 text-white rounded backdrop-blur-sm pointer-events-none"
            >
              背景
            </span>
            <!-- 拖拽把手：hover 时出现，提示可拖动排序 -->
            <div
              class="absolute left-1 p-1 bg-black/40 rounded text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-grab active:cursor-grabbing"
              :class="idx === 0 ? 'top-6' : 'top-1'"
            >
              <GripVertical class="w-3 h-3 pointer-events-none" />
            </div>
            <!-- 删除按钮：阻止冒泡，避免触发放大 -->
            <button
              type="button"
              @click.stop="deleteImage(img)"
              class="absolute top-1 right-1 p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white opacity-0 group-hover:opacity-100 transition-opacity"
              title="删除"
            >
              <Trash2 class="w-3 h-3" />
            </button>
          </article>

          <!-- 空状态提示 -->
          <div
            v-if="outputImages.length === 0 && !uploading"
            class="col-span-4 flex items-center justify-center py-8 text-sm text-gray-400"
          >
            暂无输出图片，点击上方按钮或拖入图片新增
          </div>
        </TransitionGroup>
      </div>

      <!-- 底部 -->
      <div
        class="px-6 py-4 border-t border-gray-200/50 dark:border-white/10 shrink-0 flex justify-end"
      >
        <button
          type="button"
          @click="handleClose"
          class="px-5 py-2 text-sm font-semibold bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
        >
          完成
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
