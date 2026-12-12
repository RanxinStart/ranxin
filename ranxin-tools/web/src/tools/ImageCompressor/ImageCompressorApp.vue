<script setup lang="ts">
import {
  ArrowDownToLine,
  Check,
  FileArchive,
  ImagePlus,
  LoaderCircle,
  RotateCcw,
  X,
} from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useClipboardTray } from "@/composables/useClipboardTray";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { createZip, type ZipEntry } from "@/utils/zip";

type Format = "image/webp" | "image/jpeg" | "image/png";

const FORMATS: { value: Format; label: string; ext: string }[] = [
  { value: "image/webp", label: "WebP", ext: "webp" },
  { value: "image/jpeg", label: "JPEG", ext: "jpg" },
  { value: "image/png", label: "PNG", ext: "png" },
];

interface QueueItem {
  id: string;
  name: string;
  file: File;
  sourceUrl: string;
  originalSize: number;
  status: "pending" | "done" | "error";
  resultBlob?: Blob;
  resultUrl?: string;
  resultSize?: number;
  resultName?: string;
  error?: string;
}

const items = ref<QueueItem[]>([]);
const format = ref<Format>("image/webp");
const quality = ref(0.82);
const dragOver = ref(false);
const processing = ref(false);
const zipping = ref(false);
const notice = ref("");

const formatExt = computed(() => FORMATS.find((f) => f.value === format.value)?.ext || "webp");
const doneCount = computed(() => items.value.filter((i) => i.status === "done").length);

function resultFilename(name: string): string {
  const base = name.replace(/\.[^.]+$/, "") || "image";
  return `${base}.${formatExt.value}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function ratio(item: QueueItem): string {
  if (!item.resultSize) return "";
  const cut = Math.round((1 - item.resultSize / item.originalSize) * 100);
  return cut > 0 ? `↓${cut}%` : `↑${Math.abs(cut)}%`;
}

function addFiles(files: File[]) {
  notice.value = "";
  for (const file of files) {
    if (!file.type.startsWith("image/") && !/\.(svg|png|jpe?g|webp|gif|avif)$/i.test(file.name)) {
      continue;
    }
    items.value.push({
      id: crypto.randomUUID(),
      name: file.name,
      file,
      sourceUrl: URL.createObjectURL(file),
      originalSize: file.size,
      status: "pending",
    });
  }
  if (files.length) notice.value = `已加入 ${files.length} 张图片`;
}

function onFileSelect(e: Event) {
  const input = e.target as HTMLInputElement;
  addFiles(Array.from(input.files || []));
  input.value = "";
}

async function onDrop(e: DragEvent) {
  e.preventDefault();
  dragOver.value = false;
  addFiles(await extractImagesFromDrop(e));
}

function onDragOver(e: DragEvent) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  dragOver.value = true;
}

function onPaste(e: ClipboardEvent) {
  const target = e.target;
  if (
    target instanceof HTMLElement &&
    target.closest("input, textarea, [contenteditable='true']")
  ) {
    return;
  }
  const files: File[] = [];
  for (const item of Array.from(e.clipboardData?.items || [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  if (files.length) {
    e.preventDefault();
    addFiles(files);
  }
}

async function pasteFromClipboard() {
  try {
    addFiles(await useClipboardTray().readClipboardImages());
  } catch {
    notice.value = "读取剪切板失败，请在窗口内按 Ctrl+V";
  }
}

/** 解码并编码为指定格式：createImageBitmap 失败（如 SVG）回退 img + canvas 栅格化 */
async function encodeImage(file: File, target: Format, qualityValue: number): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const ctx = (() => {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建 2D 上下文");
    return context;
  })();

  try {
    const bitmap = await createImageBitmap(file);
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    if (target === "image/jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("图片无法解析"));
        img.src = url;
      });
      const width = Math.max(1, img.naturalWidth || 1024);
      const height = Math.max(1, img.naturalHeight || 1024);
      canvas.width = width;
      canvas.height = height;
      if (target === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(img, 0, 0, width, height);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("编码失败"))),
      target,
      qualityValue,
    );
  });
}

function clearResults() {
  for (const item of items.value) {
    if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
    item.resultUrl = undefined;
    item.resultBlob = undefined;
    item.resultSize = undefined;
    item.resultName = undefined;
    item.error = undefined;
    item.status = "pending";
  }
}

function onFormatChange(value: Format) {
  if (value === format.value) return;
  format.value = value;
  clearResults();
  notice.value = "格式已变更，请重新转换";
}

function onQualityChange() {
  clearResults();
}

async function convertAll() {
  if (processing.value || items.value.length === 0) return;
  processing.value = true;
  notice.value = "";
  let failed = 0;
  for (const item of items.value) {
    item.status = "pending";
    item.error = undefined;
    try {
      const blob = await encodeImage(item.file, format.value, quality.value);
      if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
      item.resultBlob = blob;
      item.resultUrl = URL.createObjectURL(blob);
      item.resultSize = blob.size;
      item.resultName = resultFilename(item.name);
      item.status = "done";
    } catch (e) {
      item.status = "error";
      item.error = (e as { message?: string })?.message || "转换失败";
      failed += 1;
    }
  }
  processing.value = false;
  notice.value = failed ? `转换完成，${failed} 张失败` : `转换完成，共 ${items.value.length} 张`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadOne(item: QueueItem) {
  if (item.resultBlob && item.resultName) downloadBlob(item.resultBlob, item.resultName);
}

function downloadAll() {
  const results = items.value.filter((i) => i.status === "done" && i.resultBlob);
  for (const item of results) downloadOne(item);
  notice.value = `已触发 ${results.length} 个下载，如被拦截请允许站点多文件下载`;
}

async function downloadZip() {
  if (zipping.value) return;
  const results = items.value.filter((i) => i.status === "done" && i.resultBlob);
  if (!results.length) return;
  zipping.value = true;
  try {
    const used = new Set<string>();
    const entries: ZipEntry[] = [];
    for (const item of results) {
      let name = item.resultName || resultFilename(item.name);
      if (used.has(name)) {
        const dot = name.lastIndexOf(".");
        const base = dot > 0 ? name.slice(0, dot) : name;
        const ext = dot > 0 ? name.slice(dot) : "";
        let n = 2;
        while (used.has(`${base}-${n}${ext}`)) n += 1;
        name = `${base}-${n}${ext}`;
      }
      used.add(name);
      const blob = item.resultBlob;
      if (!blob) continue;
      entries.push({ name, data: new Uint8Array(await blob.arrayBuffer()) });
    }
    const blob = await createZip(entries);
    downloadBlob(blob, `ranxin-compressed-${new Date().toISOString().slice(0, 10)}.zip`);
    notice.value = `已打包 ${entries.length} 张图片`;
  } catch (e) {
    notice.value = (e as { message?: string })?.message || "打包失败";
  } finally {
    zipping.value = false;
  }
}

function removeItem(id: string) {
  const idx = items.value.findIndex((i) => i.id === id);
  if (idx < 0) return;
  const [removed] = items.value.splice(idx, 1);
  URL.revokeObjectURL(removed.sourceUrl);
  if (removed.resultUrl) URL.revokeObjectURL(removed.resultUrl);
}

function clearAll() {
  for (const item of items.value) {
    URL.revokeObjectURL(item.sourceUrl);
    if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
  }
  items.value = [];
  notice.value = "";
}

onMounted(() => window.addEventListener("paste", onPaste));
onBeforeUnmount(() => {
  window.removeEventListener("paste", onPaste);
  clearAll();
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-slate-50 text-slate-800">
    <!-- 参数栏 -->
    <div class="shrink-0 border-b border-slate-200 bg-white px-4 py-3">
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span class="text-xs font-semibold text-slate-500">格式</span>
        <div class="flex gap-1 rounded-lg bg-slate-100 p-0.5">
          <button
            v-for="f in FORMATS"
            :key="f.value"
            type="button"
            class="rounded-md px-3 py-1 text-xs font-medium transition-colors"
            :class="
              format === f.value
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            "
            @click="onFormatChange(f.value)"
          >
            {{ f.label }}
          </button>
        </div>
        <label class="flex items-center gap-2 text-xs font-semibold text-slate-500">
          质量
          <input
            v-model.number="quality"
            type="range"
            min="0.1"
            max="1"
            step="0.02"
            class="h-1 w-28 accent-sky-500"
            @change="onQualityChange"
          >
          <span class="w-9 font-mono text-slate-700">{{ Math.round(quality * 100) }}%</span>
        </label>
        <span v-if="format === 'image/png'" class="text-[11px] text-slate-400"
          >PNG 无损，质量不适用</span
        >
      </div>
      <p class="mt-1.5 text-[11px] text-slate-400">
        JPEG 透明区域自动填白；全部处理在浏览器本地完成，不上传图片。
      </p>
    </div>

    <!-- 拖放区 -->
    <div class="shrink-0 px-4 py-3">
      <article
        class="flex items-center gap-3 rounded-xl border-2 border-dashed px-4 py-3 transition-colors"
        :class="dragOver ? 'border-sky-400 bg-sky-50' : 'border-slate-300 bg-white'"
        @dragover="onDragOver"
        @dragleave="dragOver = false"
        @drop="onDrop"
      >
        <ImagePlus class="h-6 w-6 shrink-0 text-sky-500" />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-slate-700">拖入图片，或点击选择</p>
          <p class="text-[11px] text-slate-400">
            支持系统文件、快捷剪切板与参考图库拖入；在窗口内按 Ctrl+V 粘贴截图
          </p>
        </div>
        <button
          type="button"
          class="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-sky-300 hover:text-sky-600"
          @click="pasteFromClipboard"
        >
          粘贴剪切板
        </button>
        <label
          class="shrink-0 cursor-pointer rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-600"
        >
          选择文件
          <input type="file" accept="image/*" multiple class="hidden" @change="onFileSelect">
        </label>
      </article>
      <p v-if="notice" class="mt-2 text-[11px] text-sky-600">{{ notice }}</p>
    </div>

    <!-- 操作栏 -->
    <div class="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-200 px-4 pb-3">
      <button
        type="button"
        class="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-40"
        :disabled="processing || items.length === 0"
        @click="convertAll"
      >
        <LoaderCircle v-if="processing" class="h-3.5 w-3.5 animate-spin" />
        <RotateCcw v-else class="h-3.5 w-3.5" />
        {{ processing ? "转换中" : "开始转换" }}
      </button>
      <button
        type="button"
        class="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-sky-300 disabled:opacity-40"
        :disabled="doneCount === 0"
        @click="downloadAll"
      >
        <ArrowDownToLine class="h-3.5 w-3.5" />
        全部下载
      </button>
      <button
        type="button"
        class="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-sky-300 disabled:opacity-40"
        :disabled="doneCount === 0 || zipping"
        @click="downloadZip"
      >
        <LoaderCircle v-if="zipping" class="h-3.5 w-3.5 animate-spin" />
        <FileArchive v-else class="h-3.5 w-3.5" />
        ZIP 打包
      </button>
      <span class="ml-auto text-[11px] text-slate-400"
        >{{ doneCount }}/{{ items.length }}
        已转换</span
      >
      <button
        type="button"
        class="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40"
        :disabled="items.length === 0"
        @click="clearAll"
      >
        清空
      </button>
    </div>

    <!-- 队列 -->
    <div class="min-h-0 flex-1 overflow-y-auto px-4 py-3">
      <div
        v-if="items.length === 0"
        class="flex h-full flex-col items-center justify-center text-slate-400"
      >
        <ImagePlus class="mb-3 h-12 w-12 opacity-30" />
        <p class="text-sm">还没有图片</p>
        <p class="mt-1 text-xs">拖入图片开始压缩</p>
      </div>

      <div v-else class="space-y-2">
        <div
          v-for="item in items"
          :key="item.id"
          class="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5"
        >
          <img
            :src="item.sourceUrl"
            :alt="item.name"
            class="h-14 w-14 shrink-0 rounded-lg border border-slate-100 object-cover"
          >
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium text-slate-700" :title="item.name">
              {{ item.name }}
            </p>
            <p class="mt-0.5 text-[11px] text-slate-400">
              <template v-if="item.status === 'done' && item.resultSize">
                {{ formatSize(item.originalSize) }}
                <span class="mx-1 text-slate-300">→</span>
                <span class="font-semibold text-slate-600">{{ formatSize(item.resultSize) }}</span>
                <span class="ml-1.5 font-semibold text-emerald-600">{{ ratio(item) }}</span>
              </template>
              <template v-else-if="item.status === 'error'">
                <span class="text-rose-500">{{ item.error }}</span>
              </template>
              <template v-else> {{ formatSize(item.originalSize) }} · 待转换 </template>
            </p>
          </div>
          <button
            v-if="item.status === 'done'"
            type="button"
            class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-emerald-600 hover:bg-emerald-50"
            title="下载这张"
            @click="downloadOne(item)"
          >
            <ArrowDownToLine class="h-4 w-4" />
          </button>
          <Check
            v-else-if="item.status === 'pending' && processing"
            class="h-4 w-4 shrink-0 animate-pulse text-sky-400"
          />
          <button
            type="button"
            class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-rose-50 hover:text-rose-600"
            title="移除"
            @click="removeItem(item.id)"
          >
            <X class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
