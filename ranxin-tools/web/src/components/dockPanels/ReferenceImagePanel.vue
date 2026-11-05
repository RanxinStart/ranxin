<script setup lang="ts">
import { Check, Copy, ImagePlus, Plus, X } from "@lucide/vue";
import { onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { REFERENCE_DRAG_MIME } from "@/composables/useImageDrop";
import { useImageUpload } from "@/composables/useImageUpload";

interface ReferenceImage {
  id: string;
  cos_key: string;
  cos_url: string;
  filename: string | null;
  content_hash: string | null;
  label: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

const { uploadImage } = useImageUpload();

const emit = defineEmits<(e: "count-change", count: number) => void>();

const items = ref<ReferenceImage[]>([]);
const loading = ref(false);
const uploading = ref(false);
const fileRef = ref<HTMLInputElement | null>(null);

function notifyCount() {
  emit("count-change", items.value.length);
}

onMounted(async () => {
  await fetchList();
});

async function fetchList() {
  loading.value = true;
  try {
    items.value = ((await apiClient.get("/reference-images")) as ReferenceImage[]) || [];
    notifyCount();
  } catch (e) {
    console.error("Failed to load reference images", e);
  } finally {
    loading.value = false;
  }
}

async function handleFileSelect(e: Event) {
  const target = e.target as HTMLInputElement;
  const files = Array.from(target.files || []);
  target.value = "";
  if (files.length === 0) return;

  uploading.value = true;
  try {
    for (const file of files) {
      // 1. 走公共上传接口（带去重）
      const uploaded = await uploadImage(file, {
        app: "ranxin-tools",
        tool: "reference-images",
      });
      // 2. 注册到参考图库
      await apiClient.post("/reference-images", {
        cos_key: uploaded.cos_key,
        cos_url: uploaded.cos_url,
        filename: uploaded.filename,
        content_hash: uploaded.content_hash,
      });
    }
    await fetchList();
  } catch (e) {
    console.error("Failed to upload reference image", e);
    alert("上传失败，请重试");
  } finally {
    uploading.value = false;
  }
}

async function deleteItem(id: string) {
  if (!confirm("确定删除这张参考图吗？")) return;
  try {
    await apiClient.delete(`/reference-images/${id}`);
    items.value = items.value.filter((i) => i.id !== id);
    notifyCount();
  } catch (e) {
    console.error("Failed to delete reference image", e);
  }
}

/**
 * 拖拽出库：写入 cos_url + filename
 *
 * 目标 drop 时 fetch cos_url 转 File，然后走正常 uploadImage 链路。
 * convertToWebP 检测到 WebP 输入会跳过重编码，hash 与首次上传一致，
 * 后端去重命中，直接复用 COS 对象，零质量损失。
 */
function onDragStart(e: DragEvent, item: ReferenceImage) {
  if (!e.dataTransfer) return;
  const payload = JSON.stringify({
    cos_url: item.cos_url,
    filename: item.filename || "reference",
  });
  e.dataTransfer.setData(REFERENCE_DRAG_MIME, payload);
  e.dataTransfer.effectAllowed = "copy";
  e.dataTransfer.setData("text/plain", item.filename || "reference");
}

/** 复制图片到系统剪切板（转 PNG 以保证兼容性） */
const copiedId = ref<string | null>(null);
async function copyImage(item: ReferenceImage) {
  try {
    const res = await fetch(item.cos_url);
    const blob = await res.blob();
    // 转 PNG：剪切板对 image/png 支持最广
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("无法获取画布上下文");
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (!pngBlob) throw new Error("图片转换失败");
    await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
    copiedId.value = item.id;
    setTimeout(() => {
      if (copiedId.value === item.id) copiedId.value = null;
    }, 1500);
  } catch (e) {
    console.error("Failed to copy image", e);
    alert("复制失败，浏览器可能不支持");
  }
}

function formatTime(ts: string) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
</script>

<template>
  <div class="flex flex-col h-full">
    <!-- 顶部操作栏 -->
    <div
      class="shrink-0 px-3 py-2.5 border-b border-gray-200/50 dark:border-white/10 flex items-center gap-2"
    >
      <button
        type="button"
        @click="fileRef?.click()"
        :disabled="uploading"
        class="flex-1 flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20 rounded-lg transition-colors disabled:opacity-50"
      >
        <div
          v-if="uploading"
          class="animate-spin rounded-full h-3 w-3 border-2 border-purple-500/30 border-t-purple-500"
        />
        <Plus v-else class="w-3.5 h-3.5" />
        {{ uploading ? "上传中" : "添加参考图" }}
      </button>
      <input
        type="file"
        ref="fileRef"
        class="hidden"
        accept="image/*"
        multiple
        @change="handleFileSelect"
      >
    </div>

    <!-- 列表区 -->
    <div class="flex-1 overflow-y-auto custom-scrollbar p-3">
      <!-- 加载中 -->
      <div v-if="loading" class="flex items-center justify-center h-full">
        <div
          class="animate-spin rounded-full h-6 w-6 border-2 border-gray-300 border-t-purple-500"
        />
      </div>

      <!-- 空状态 -->
      <div
        v-else-if="items.length === 0"
        class="h-full flex flex-col items-center justify-center text-gray-400 gap-2 px-4 text-center"
      >
        <ImagePlus class="w-8 h-8 opacity-40" />
        <p class="text-xs">暂无参考图</p>
        <p class="text-[10px] leading-relaxed opacity-70">
          点击上方按钮上传常用参考图<br>
          长期保存，随时拖拽复用
        </p>
      </div>

      <!-- 参考图网格 -->
      <div v-else class="grid grid-cols-2 gap-2">
        <figure
          v-for="item in items"
          :key="item.id"
          draggable="true"
          @dragstart="onDragStart($event, item)"
          class="group relative aspect-square rounded-lg overflow-hidden border border-gray-200/50 dark:border-white/10 cursor-grab active:cursor-grabbing hover:ring-2 hover:ring-purple-400 transition-all"
          :title="`拖拽到上传区 · ${item.label || item.filename || '参考图'}`"
        >
          <img
            :src="item.cos_url"
            alt=""
            class="w-full h-full object-cover pointer-events-none"
            loading="lazy"
          >

          <!-- 顶部标签/文件名 -->
          <div
            v-if="item.label || item.filename"
            class="absolute top-0 left-0 right-0 px-1.5 py-0.5 bg-gradient-to-b from-black/60 to-transparent"
          >
            <span class="text-[9px] text-white/90 font-medium truncate block">{{
              item.label || item.filename
            }}</span>
          </div>

          <!-- 底部日期 -->
          <div
            class="absolute bottom-0 left-0 right-0 px-1.5 py-0.5 bg-gradient-to-t from-black/60 to-transparent"
          >
            <span class="text-[9px] text-white/70 font-mono">{{
              formatTime(item.created_at)
            }}</span>
          </div>

          <!-- 操作按钮组 -->
          <div
            class="absolute top-1 right-1 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
          >
            <button
              type="button"
              @click.stop="copyImage(item)"
              class="p-1 bg-black/50 hover:bg-black/70 rounded-full text-white backdrop-blur-sm transition-colors"
              :title="copiedId === item.id ? '已复制' : '复制到剪切板'"
            >
              <Check v-if="copiedId === item.id" class="w-2.5 h-2.5 text-green-400" />
              <Copy v-else class="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              @click.stop="deleteItem(item.id)"
              class="p-1 bg-red-500/80 hover:bg-red-600 rounded-full text-white transition-colors"
              title="删除"
            >
              <X class="w-2.5 h-2.5" />
            </button>
          </div>

          <!-- 拖拽提示遮罩 -->
          <div
            class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none"
          >
            <span class="text-[9px] text-white font-semibold tracking-wide">拖拽上传 →</span>
          </div>
        </figure>
      </div>

      <!-- 底部提示 -->
      <p v-if="items.length" class="mt-3 text-[10px] text-gray-400 text-center leading-relaxed">
        {{ items.length }} 张参考图 · 拖拽到上传区即可复用
      </p>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 5px;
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
