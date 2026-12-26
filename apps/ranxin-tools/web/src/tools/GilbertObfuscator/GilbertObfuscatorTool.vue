<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  ScanSearch,
  Search,
  Upload,
} from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { sessionVersion } from "@/auth/useAuth";
import { useConfirm } from "@/composables/useConfirm";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { useToast } from "@/composables/useToast";
import ImagePreview from "@/popup/scene-manager/ImagePreview.vue";
import SavedImagesPanel from "./components/SavedImagesPanel.vue";
import ScreenshotRecoveryPanel from "./components/ScreenshotRecoveryPanel.vue";
import { type GilbertImage, useGilbertImages } from "./composables/useGilbertImages";
import { createEngine, type Engine, MAX_AUTO_ROUNDS, MAX_CANDIDATES, search } from "./engine";
import initWasm from "./gilbert.wasm?init";

const toast = useToast();
const {
  images,
  loading: imagesLoading,
  savedError,
  canSaveToCos,
  refresh,
  savePng,
  remove,
} = useGilbertImages();

// ============ 工作区状态 ============

/** 当前图像像素（唯一事实来源：所有置换在 ImageData 上做，绝不回读 canvas） */
const imageData = ref<ImageData | null>(null);
const imageInfo = ref<{ name: string; width: number; height: number } | null>(null);
const canvasEl = ref<HTMLCanvasElement | null>(null);
const fileInputEl = ref<HTMLInputElement | null>(null);

let engine: Engine | undefined;
let steps: ReturnType<typeof search> | undefined;
let disposed = false;
let moreInRound = false;
onBeforeUnmount(() => {
  disposed = true;
  autoCancel.value = true;
  steps = undefined;
  engine = undefined;
});

async function prepare(data: ImageData) {
  if (engine?.width !== data.width || engine.height !== data.height) {
    engine = createEngine(await initWasm(), data.width, data.height);
  }
  engine.prepare(data);
  return engine;
}

/** processing: null 空闲；'obfuscate' | 'deobfuscate' 置换中 */
const processing = ref<null | "obfuscate" | "deobfuscate">(null);
const saving = ref(false);
const autoRunning = ref(false);
const autoPaused = ref(false);
const autoCancel = ref(false);
/** 用户点「还原成功」后再次搜索：跳过当前是否已正常的预检，直接从当前图跑 A-1 / A+1 */
const autoSkipInitialCheck = ref(false);
const autoRound = ref(0);
const checkedCount = ref(0);
const autoMessage = ref("");
/** 当前块连接处色差，供纯色图片确认置换是否真的在推进 */
const autoScore = ref<number | null>(null);
/** 当前图片前若干字节的签名，用于确认像素是否真的在变 */
const autoSignature = ref("");
/** 上次置换耗时（ms） */
const lastDuration = ref<number | null>(null);
const dragOver = ref(false);
const screenshotOpen = ref(false);
const screenshotPanelWrapEl = ref<HTMLDivElement | null>(null);
watch(screenshotOpen, async (open) => {
  if (!open) return;
  await nextTick();
  screenshotPanelWrapEl.value?.scrollIntoView({ behavior: "auto", block: "start" });
});

const pixelCount = ref(0);

function resetSearch() {
  autoMessage.value = "";
  autoSignature.value = "";
  autoScore.value = null;
  autoSkipInitialCheck.value = false;
  steps = undefined;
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

let loadRevision = 0;
async function loadImage(file: File) {
  if (disposed || processing.value || saving.value || autoRunning.value) return;
  const request = ++loadRevision;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    if (
      request !== loadRevision ||
      disposed ||
      processing.value ||
      saving.value ||
      autoRunning.value
    )
      return;
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("无法创建 2D 上下文");
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);

    screenshotOpen.value = false;
    resetSearch();
    if (engine?.width !== canvas.width || engine.height !== canvas.height) engine = undefined;
    imageData.value = data;
    imageInfo.value = { name: file.name, width: canvas.width, height: canvas.height };
    pixelCount.value = canvas.width * canvas.height;
    lastDuration.value = null;
    // 首次载入时 canvas 位于 v-else 分支，DOM 更新是异步的——必须等 nextTick
    // 挂载完成后再渲染，否则 canvasEl 为 null 导致画布空白
    await nextTick();
    renderCanvas();
  } catch (err) {
    if (request !== loadRevision || disposed) return;
    console.error("图片载入失败:", err);
    const msg = err instanceof Error ? err.message : "";
    toast.error(`图片载入失败: ${msg || "不支持的格式"}`);
  } finally {
    bitmap?.close();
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
  if (!imageData.value || processing.value || autoRunning.value) return;
  processing.value = inverse ? "deobfuscate" : "obfuscate";
  resetSearch();
  const t0 = performance.now();
  try {
    await nextPaint();
    const current = await prepare(imageData.value);
    imageData.value = current.render(inverse ? -1 : 1);
    renderCanvas();
    lastDuration.value = Math.round(performance.now() - t0);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "图片置换失败");
  } finally {
    processing.value = null;
  }
}

async function runAutoSearch() {
  const t0 = performance.now();
  autoRunning.value = true;
  autoPaused.value = false;
  autoCancel.value = false;
  autoMessage.value = "";
  try {
    await nextPaint();
    if (!imageData.value || autoCancel.value) return;
    if (!steps) {
      const current = await prepare(imageData.value);
      steps = search(current, autoSkipInitialCheck.value);
      autoSkipInitialCheck.value = false;
    }
    while (!autoCancel.value && !disposed && engine) {
      const step = steps.next();
      if (step.done) {
        autoMessage.value = `已检查 ${checkedCount.value} 个候选，未确认正常`;
        return;
      }
      checkedCount.value = step.value.checked;
      moreInRound = step.value.more;
      const { position, score, found } = step.value;
      autoRound.value = Math.abs(position);
      autoScore.value = score;
      const data = engine.render(position);
      imageData.value = data;
      autoSignature.value = Array.from(data.data.slice(0, 8))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      renderCanvas();
      if (found) {
        autoPaused.value = true;
        autoMessage.value =
          position === 0
            ? "当前图片疑似正常，请确认还原结果"
            : `${position < 0 ? "解混淆" : "混淆"} ${autoRound.value} 轮后疑似正常，请确认还原结果`;
        return;
      }
      await nextPaint();
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : "自动寻找失败");
  } finally {
    if (autoCancel.value) autoMessage.value = `已手动停止（已检查 ${checkedCount.value} 个候选）`;
    if (!autoPaused.value) {
      autoRunning.value = false;
      steps = undefined;
    }
    lastDuration.value = Math.round(performance.now() - t0);
  }
}

function autoFind() {
  if (!imageData.value || processing.value || autoRunning.value) return;
  checkedCount.value = 0;
  autoRound.value = 0;
  autoScore.value = null;
  autoSignature.value = "";
  void runAutoSearch();
}

function continueAutoSearch() {
  if (!autoPaused.value) return;
  if (!moreInRound && autoRound.value >= MAX_AUTO_ROUNDS) {
    steps = undefined;
    autoSkipInitialCheck.value = true;
    checkedCount.value = 0;
    autoRound.value = 0;
  }
  void runAutoSearch();
}

function endAutoSearch() {
  steps = undefined;
  autoPaused.value = false;
  autoRunning.value = false;
  autoSkipInitialCheck.value = true;
  autoMessage.value = `还原成功（已检查 ${checkedCount.value} 个候选）`;
}

function applyScreenshot(data: ImageData) {
  screenshotOpen.value = false;
  if (!imageInfo.value) return;
  resetSearch();
  engine = undefined;
  imageData.value = data;
  imageInfo.value = { ...imageInfo.value, width: data.width, height: data.height };
  pixelCount.value = data.width * data.height;
  lastDuration.value = null;
  renderCanvas();
}

// ============ 保存到 COS ============

function canvasToPng(): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = canvasEl.value;
    if (!canvas?.width || !canvas.height) {
      reject(new Error("画布未就绪"));
      return;
    }
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG 编码失败"))), "image/png");
  });
}

async function saveCurrent() {
  if (!imageData.value || !imageInfo.value || saving.value || !canSaveToCos.value) return;
  const { width, height } = imageData.value;
  const session = sessionVersion.value;
  saving.value = true;
  try {
    const blob = await canvasToPng();
    if (disposed) return;
    const rec = await savePng(blob, width, height, session);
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
  void refresh();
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
          class="w-16 h-16 rounded-[3px] bg-sakura-light/30 text-sakura-deep flex items-center justify-center mb-4"
        >
          <Upload class="w-8 h-8" />
        </div>
        <p class="text-ink font-bold text-lg">点击选择图片，或拖到这里</p>
        <p class="text-ink-dim text-xs mt-2">
          支持从工具坞·剪切板暂存盘 / 参考图库直接拖入 · 全程本地处理，图片不会上传
        </p>
      </button>

      <!-- 画布 + 操作区（有图时） -->
      <div v-else class="space-y-4">
        <!-- 操作栏：文件、手动、搜寻、保存分组；状态与操作不抢占同一行 -->
        <div class="glass-card !hover:translate-y-0 p-3 sm:p-4 space-y-3">
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-b border-gold-line/50 pb-3"
          >
            <div class="min-w-0 flex-1 flex items-center gap-2">
              <ImageIcon class="w-4 h-4 shrink-0 text-ink-dim" />
              <div class="min-w-0">
                <p class="text-sm font-medium text-ink truncate" :title="imageInfo?.name">
                  {{ imageInfo?.name }}
                </p>
                <p class="text-[11px] text-ink-dim font-mono">
                  {{ imageInfo?.width }}×{{ imageInfo?.height }} ·
                  {{ pixelCount.toLocaleString() }} 像素
                </p>
              </div>
            </div>
            <button
              type="button"
              class="toolbar-button"
              :disabled="processing !== null || saving || autoRunning || screenshotOpen"
              @click="fileInputEl?.click()"
            >
              <RefreshCw class="w-4 h-4" />
              重新选择
            </button>
          </div>

          <div class="grid grid-cols-1 md:flex md:flex-wrap md:items-end gap-3">
            <div class="toolbar-group md:min-w-[220px]">
              <span class="toolbar-label">手动置换</span>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  class="toolbar-button justify-center"
                  :disabled="processing !== null || saving || autoRunning || screenshotOpen"
                  @click="applyPermutation(true)"
                >
                  <Loader2 v-if="processing === 'deobfuscate'" class="w-4 h-4 animate-spin" />
                  <ArrowLeft v-else class="w-4 h-4" />
                  {{ processing === "deobfuscate" ? "上一轮中..." : "上一轮" }}
                </button>
                <button
                  type="button"
                  class="toolbar-button justify-center"
                  :disabled="processing !== null || saving || autoRunning || screenshotOpen"
                  @click="applyPermutation(false)"
                >
                  {{ processing === "obfuscate" ? "下一轮中..." : "下一轮" }}
                  <Loader2 v-if="processing === 'obfuscate'" class="w-4 h-4 animate-spin" />
                  <ArrowRight v-else class="w-4 h-4" />
                </button>
              </div>
            </div>

            <div class="toolbar-group md:min-w-[260px]">
              <span class="toolbar-label">恢复搜寻</span>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  class="toolbar-button toolbar-primary justify-center"
                  :disabled="processing !== null || saving || autoRunning || screenshotOpen"
                  @click="autoFind"
                >
                  <Loader2 v-if="autoRunning && !autoPaused" class="w-4 h-4 animate-spin" />
                  <Search v-else class="w-4 h-4" />
                  {{ autoRunning ? (autoPaused ? "等待确认" : "寻找中…") : "自动寻找" }}
                </button>
                <button
                  type="button"
                  class="toolbar-button justify-center"
                  :class="screenshotOpen ? 'toolbar-selected' : ''"
                  :aria-expanded="screenshotOpen"
                  :disabled="processing !== null || saving || autoRunning"
                  @click="screenshotOpen = !screenshotOpen"
                >
                  <ScanSearch class="w-4 h-4" /> {{ screenshotOpen ? "收起截图搜寻" : "截图搜寻" }}
                </button>
              </div>
            </div>

            <div class="toolbar-group md:ml-auto">
              <span class="toolbar-label">保存</span>
              <button
                type="button"
                class="toolbar-button justify-center w-full md:w-auto"
                :disabled="
                  processing !== null || saving || autoRunning || screenshotOpen || !canSaveToCos
                "
                :title="canSaveToCos ? undefined : savedError || '正在检查云端图片服务'"
                @click="saveCurrent"
              >
                <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
                <Save v-else class="w-4 h-4" />
                {{ saving ? "保存中..." : "保存到 COS" }}
              </button>
            </div>
          </div>

          <div
            v-if="autoRunning || autoMessage || autoScore !== null || lastDuration !== null"
            class="flex flex-wrap items-center justify-between gap-2 border-t border-gold-line/50 pt-2"
          >
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-dim">
              <span v-if="autoRunning" class="font-mono"
                >{{ checkedCount }}/{{ MAX_CANDIDATES }}
                · {{ autoPaused ? "等待确认" : "正在寻找" }}</span
              >
              <span v-if="lastDuration !== null">上次操作 {{ lastDuration }}ms</span>
              <span v-if="autoScore !== null" class="font-mono"
                >块连接处色差 {{ autoScore.toFixed(1) }}</span
              >
              <span v-if="autoSignature" class="font-mono">像素签名 {{ autoSignature }}</span>
              <span v-if="autoMessage" class="text-sakura-deep font-medium" role="status">{{
                autoMessage
              }}</span>
            </div>
            <div v-if="autoRunning" class="flex flex-wrap gap-1.5">
              <button
                v-if="!autoPaused"
                type="button"
                class="toolbar-button toolbar-small"
                @click="autoCancel = true"
              >
                停止寻找
              </button>
              <template v-if="autoPaused">
                <button
                  type="button"
                  class="toolbar-button toolbar-small"
                  @click="continueAutoSearch"
                >
                  误判继续
                </button>
                <button
                  type="button"
                  class="toolbar-button toolbar-primary toolbar-small"
                  @click="endAutoSearch"
                >
                  还原成功
                </button>
              </template>
            </div>
          </div>
        </div>

        <!-- 画布：透明区显示棋盘格 -->
        <div
          class="glass-card !hover:translate-y-0 flex items-center justify-center overflow-auto checkerboard"
          :class="screenshotOpen ? 'max-h-[24vh] p-2' : 'max-h-[62vh] p-3'"
          aria-hidden="true"
          @dragover="onDragOver"
          @dragleave="onDragLeave"
          @drop.prevent="onDrop"
        >
          <div
            v-if="dragOver"
            class="absolute inset-3 z-10 rounded-[3px] border-2 border-dashed border-sakura bg-sakura-light/20 flex items-center justify-center pointer-events-none"
          >
            <span class="text-sakura-deep font-bold text-sm bg-white/70 px-4 py-2 rounded-full"
              >松开替换当前图片</span
            >
          </div>
          <canvas
            ref="canvasEl"
            class="max-w-full object-contain rounded-[3px]"
            :class="screenshotOpen ? 'max-h-[20vh]' : 'max-h-[56vh]'"
            :alt="imageInfo?.name"
          />
        </div>

        <div v-if="screenshotOpen && imageData" ref="screenshotPanelWrapEl" class="scroll-mt-3">
          <ScreenshotRecoveryPanel
            :source="imageData"
            @close="screenshotOpen = false"
            @apply="applyScreenshot"
          />
        </div>

        <!-- 说明 -->
        <p class="text-[11px] leading-relaxed text-ink-dim px-1">
          每点一次，全部像素沿 Gilbert
          曲线整体移位一轮（黄金比例步长）。「下一轮」＝通用工具的「混淆」，「上一轮」＝「解混淆」，与它们逐像素兼容、可互解；
          两者互为逆操作，可链式执行（点 N 次下一轮需点 N 次上一轮还原）；
          「自动寻找」向前、向后各搜 {{ MAX_AUTO_ROUNDS }} 轮，最多检查
          {{ MAX_CANDIDATES }}
          个候选。发现疑似正常的图片时，可选「误判继续」或「还原成功」。搜索中可随时手动停止。
          保存导出为无损 PNG。对 JPEG 等有损格式来源的图片会有轻微色差。
        </p>
      </div>

      <input ref="fileInputEl" type="file" accept="image/*" class="hidden" @change="onFileChange">
    </section>

    <!-- ============ 已保存列表 ============ -->
    <section v-if="!savedError || images.length > 0">
      <div class="flex items-center gap-4 px-1 mb-4">
        <h3 class="font-sans text-lg font-bold text-ink flex items-center gap-2">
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
    <div
      v-if="savedError"
      class="flex flex-wrap items-center gap-2 text-xs text-ink-dim px-1"
      role="status"
    >
      <span>{{ savedError }} · 本地处理仍可用。</span>
      <button
        type="button"
        class="font-medium text-violet-600"
        :disabled="imagesLoading"
        @click="refresh"
      >
        {{ imagesLoading ? "正在重试…" : "重试" }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.toolbar-group {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}
.toolbar-label {
  color: var(--color-ink-dim);
  font-size: 0.6875rem;
  font-weight: 600;
  padding-left: 0.1rem;
}
.toolbar-button {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.25rem;
  padding: 0.4rem 0.7rem;
  border: 1px solid var(--color-gold-line);
  border-radius: 0.5rem;
  background: rgba(255, 255, 255, 0.7);
  color: var(--color-ink);
  font-size: 0.8125rem;
  font-weight: 600;
  white-space: nowrap;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.toolbar-button:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.95);
}
.toolbar-button:focus-visible {
  outline: 2px solid #8b5cf6;
  outline-offset: 2px;
}
.toolbar-button:disabled {
  opacity: 0.48;
  cursor: not-allowed;
}
.toolbar-primary {
  background: #7862bc;
  color: white;
  border-color: #7862bc;
}
.toolbar-primary:hover:not(:disabled) {
  background: #6953a9;
}
.toolbar-selected {
  background: #ede8fb;
  border-color: #b5a5e2;
  color: #5d4a9d;
}
.toolbar-small {
  min-height: 1.875rem;
  font-size: 0.75rem;
  padding: 0.3rem 0.6rem;
}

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
