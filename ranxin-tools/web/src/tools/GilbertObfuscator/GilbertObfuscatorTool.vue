<script setup lang="ts">
import { ImageIcon, Loader2, RefreshCw, Save, Shuffle, ShuffleIcon, Upload } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { nextTick, onMounted, ref } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { useToast } from "@/composables/useToast";
import ImagePreview from "@/popup/scene-manager/ImagePreview.vue";
import SavedImagesPanel from "./components/SavedImagesPanel.vue";
import {
  buildPermutation,
  deobfuscateImageData,
  obfuscateImageData,
} from "./composables/useGilbert";
import { type GilbertImage, useGilbertImages } from "./composables/useGilbertImages";

const toast = useToast();
const { images, loading: imagesLoading, refresh, savePng, remove } = useGilbertImages();

// ============ 工作区状态 ============

/** 当前图像像素（唯一事实来源：所有置换在 ImageData 上做，绝不回读 canvas） */
const imageData = ref<ImageData | null>(null);
const imageInfo = ref<{ name: string; width: number; height: number } | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const fileInputEl = ref<HTMLInputElement | null>(null);

/** 置换缓存（按尺寸：同尺寸图像曲线确定，重复操作零重建成本） */
let permCache: { key: string; perm: Uint32Array } | null = null;

/** processing: null 空闲；'obfuscate' | 'deobfuscate' 置换中 */
const processing = ref<null | "obfuscate" | "deobfuscate">(null);
const saving = ref(false);
/** 上次置换耗时（ms） */
const lastDuration = ref<number | null>(null);
const dragOver = ref(false);

const pixelCount = ref(0);

function getPerm(w: number, h: number): Uint32Array {
  const key = `${w}x${h}`;
  if (permCache?.key === key) return permCache.perm;
  const perm = buildPermutation(w, h);
  permCache = { key, perm };
  return perm;
}

/** 双 rAF：让 busy 态 spinner 先渲染上屏，再进入同步重计算 */
async function nextPaint() {
  await new Promise((r) => requestAnimationFrame(r));
  await new Promise((r) => requestAnimationFrame(r));
}

/** ImageData 写入显示 canvas（仅显示用途） */
function renderCanvas() {
  const canvas = canvasEl.value;
  const data = imageData.value;
  if (!canvas || !data) return;
  canvas.width = data.width;
  canvas.height = data.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(data, 0, 0);
}

// ============ 图片载入 ============

async function loadImage(file: File) {
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("无法创建 2D 上下文");
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();

    imageData.value = ctx.getImageData(0, 0, canvas.width, canvas.height);
    imageInfo.value = { name: file.name, width: canvas.width, height: canvas.height };
    pixelCount.value = canvas.width * canvas.height;
    lastDuration.value = null;
    // 首次载入时 canvas 位于 v-else 分支，DOM 更新是异步的——必须等 nextTick
    // 挂载完成后再渲染，否则 canvasEl 为 null 导致画布空白
    await nextTick();
    renderCanvas();
  } catch (err) {
    console.error("图片载入失败:", err);
    const msg = err instanceof Error ? err.message : "";
    toast.error(`图片载入失败: ${msg || "不支持的格式"}`);
  }
}

function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) void loadImage(file);
  input.value = "";
}

async function onDrop(e: DragEvent) {
  dragOver.value = false;
  const files = await extractImagesFromDrop(e);
  if (files.length > 0) void loadImage(files[0]);
}

function onDragOver(e: DragEvent) {
  e.preventDefault();
  dragOver.value = true;
}

function onDragLeave() {
  dragOver.value = false;
}

// ============ 混淆 / 解混淆 ============

async function applyPermutation(inverse: boolean) {
  if (!imageData.value || processing.value) return;
  processing.value = inverse ? "deobfuscate" : "obfuscate";
  await nextPaint();

  const t0 = performance.now();
  const perm = getPerm(imageData.value.width, imageData.value.height);
  imageData.value = inverse
    ? deobfuscateImageData(imageData.value, perm)
    : obfuscateImageData(imageData.value, perm);
  renderCanvas();
  lastDuration.value = Math.round(performance.now() - t0);

  processing.value = null;
}

// ============ 保存到 COS ============

function canvasToPng(): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = canvasEl.value;
    if (!canvas) {
      reject(new Error("画布未就绪"));
      return;
    }
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG 编码失败"))), "image/png");
  });
}

async function saveCurrent() {
  if (!imageData.value || !imageInfo.value || saving.value) return;
  saving.value = true;
  try {
    const blob = await canvasToPng();
    const rec = await savePng(blob, imageInfo.value.width, imageInfo.value.height);
    images.value.unshift(rec);
    toast.success(`已保存 ${rec.filename}`);
  } catch (err) {
    console.error("保存失败:", err);
    const msg = err instanceof Error ? err.message : "";
    toast.error(msg || "保存失败，请稍后重试", 3500);
  } finally {
    saving.value = false;
  }
}

// ============ 已保存列表 ============

function openPreview(img: GilbertImage) {
  useFunctionComponent({
    component: ImagePreview,
    props: { urls: [img.cos_url] },
  });
}

async function handleRemove(img: GilbertImage) {
  const ok = await useConfirm({
    title: "删除保存记录",
    message: `确定删除 ${img.filename} 的记录吗？COS 对象将保留，可重新上传恢复。`,
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await remove(img.id);
    toast.success("记录已删除");
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    toast.error(msg || "删除失败");
  }
}

onMounted(() => {
  refresh().catch(() => toast.error("已保存列表加载失败"));
});
</script>

<template>
  <div class="space-y-8">
    <!-- ============ 工作区 ============ -->
    <section>
      <!-- 载入区（无图时） -->
      <button
        v-if="!imageData"
        type="button"
        class="glass-card !hover:translate-y-0 border-2 border-dashed !border-sakura-light/60 flex flex-col items-center justify-center py-16 px-6 text-left cursor-pointer transition-colors"
        :class="dragOver ? 'bg-sakura-light/20' : ''"
        @click="fileInputEl?.click()"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop.prevent="onDrop"
      >
        <div
          class="w-16 h-16 rounded-2xl bg-sakura-light/30 text-sakura-deep flex items-center justify-center mb-4"
        >
          <Upload class="w-8 h-8" />
        </div>
        <p class="text-text-main font-bold text-lg">点击选择图片，或拖到这里</p>
        <p class="text-text-sub text-xs mt-2">
          支持从工具坞·剪切板暂存盘 / 参考图库直接拖入 · 全程本地处理，图片不会上传
        </p>
      </button>

      <!-- 画布 + 操作区（有图时） -->
      <div v-else class="space-y-4">
        <!-- 画布：透明区显示棋盘格 -->
        <div
          class="glass-card !hover:translate-y-0 p-3 flex items-center justify-center overflow-auto max-h-[62vh] checkerboard"
          aria-hidden="true"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
          @drop.prevent="onDrop"
        >
          <div
            v-if="dragOver"
            class="absolute inset-3 z-10 rounded-xl border-2 border-dashed border-sakura bg-sakura-light/20 flex items-center justify-center pointer-events-none"
          >
            <span class="text-sakura-deep font-bold text-sm bg-white/70 px-4 py-2 rounded-full"
              >松开替换当前图片</span
            >
          </div>
          <canvas
            ref="canvasEl"
            class="max-w-full max-h-[56vh] object-contain rounded-lg shadow-sm"
            :alt="imageInfo?.name"
          />
        </div>

        <!-- 操作栏 -->
        <div class="glass-card !hover:translate-y-0 px-5 py-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-text-main bg-white/50 dark:bg-white/10 hover:bg-white/80 dark:hover:bg-white/20 border border-white/60 dark:border-white/10 transition-colors"
            :disabled="processing !== null || saving"
            @click="fileInputEl?.click()"
          >
            <RefreshCw class="w-4 h-4" />
            重新选择
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold text-white bg-sakura hover:bg-sakura-deep shadow-sakura-glow transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="processing !== null || saving"
            @click="applyPermutation(false)"
          >
            <Loader2 v-if="processing === 'obfuscate'" class="w-4 h-4 animate-spin" />
            <Shuffle v-else class="w-4 h-4" />
            {{ processing === "obfuscate" ? "下一轮中..." : "下一轮" }}
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold text-white bg-sky-500 hover:bg-sky-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="processing !== null || saving"
            @click="applyPermutation(true)"
          >
            <Loader2 v-if="processing === 'deobfuscate'" class="w-4 h-4 animate-spin" />
            <ShuffleIcon v-else class="w-4 h-4" />
            {{ processing === "deobfuscate" ? "上一轮中..." : "上一轮" }}
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-xl text-sm font-bold text-white bg-emerald-500 hover:bg-emerald-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="processing !== null || saving"
            @click="saveCurrent"
          >
            <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
            <Save v-else class="w-4 h-4" />
            {{ saving ? "保存中..." : "保存到 COS" }}
          </button>

          <!-- 图像信息 -->
          <div class="ml-auto text-xs text-text-sub flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="font-mono">{{ imageInfo?.width }}×{{ imageInfo?.height }}</span>
            <span>{{ pixelCount.toLocaleString() }} 像素</span>
            <span v-if="lastDuration !== null" class="text-sakura-deep font-medium"
              >上次操作 {{ lastDuration }}ms</span
            >
          </div>
        </div>

        <!-- 说明 -->
        <p class="text-[11px] leading-relaxed text-text-sub px-1">
          每点一次，全部像素沿 Gilbert
          曲线整体移位一轮（黄金比例步长）。「下一轮」＝通用工具的「混淆」，「上一轮」＝「解混淆」，与它们逐像素兼容、可互解；
          两者互为逆操作，可链式执行（点 N 次下一轮需点 N 次上一轮还原）；
          保存导出为无损 PNG。对 JPEG 等有损格式来源的图片会有轻微色差。
        </p>
      </div>

      <input ref="fileInputEl" type="file" accept="image/*" class="hidden" @change="onFileChange">
    </section>

    <!-- ============ 已保存列表 ============ -->
    <section>
      <div class="flex items-center gap-4 px-1 mb-4">
        <h3 class="font-sans text-lg font-bold text-text-main flex items-center gap-2">
          <ImageIcon class="w-4.5 h-4.5 text-sakura-deep" />
          已保存的图片
        </h3>
        <div class="flex-1 h-px bg-gradient-to-r from-sakura-deep/40 to-transparent" />
      </div>
      <SavedImagesPanel
        :images="images"
        :loading="imagesLoading"
        @preview="openPreview"
        @remove="handleRemove"
      />
    </section>
  </div>
</template>

<style scoped>
/* 透明像素棋盘格背景（区分透明区与白色） */
.checkerboard {
  background-image:
    linear-gradient(45deg, rgba(128, 128, 128, 0.15) 25%, transparent 25%),
    linear-gradient(-45deg, rgba(128, 128, 128, 0.15) 25%, transparent 25%),
    linear-gradient(45deg, transparent 75%, rgba(128, 128, 128, 0.15) 75%),
    linear-gradient(-45deg, transparent 75%, rgba(128, 128, 128, 0.15) 75%);
  background-size: 16px 16px;
  background-position:
    0 0,
    0 8px,
    8px -8px,
    -8px 0;
}
</style>
