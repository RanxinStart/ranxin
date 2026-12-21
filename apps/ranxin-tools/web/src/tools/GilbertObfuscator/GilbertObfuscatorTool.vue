<script setup lang="ts">
import {
  ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Shuffle,
  ShuffleIcon,
  Upload,
} from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { nextTick, onMounted, ref } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { extractImagesFromDrop } from "@/composables/useImageDrop";
import { useToast } from "@/composables/useToast";
import ImagePreview from "@/popup/scene-manager/ImagePreview.vue";
import SavedImagesPanel from "./components/SavedImagesPanel.vue";
import {
  buildConnectionMap,
  buildPermutation,
  connectionSmoothness,
  deobfuscateImageData,
  type GilbertConnectionMap,
  NORMAL_DROP_RATIO,
  obfuscateImageData,
  searchStep,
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
let permCache: {
  key: string;
  perm: Uint32Array;
  connections: GilbertConnectionMap;
} | null = null;

/** processing: null 空闲；'obfuscate' | 'deobfuscate' 置换中 */
const processing = ref<null | "obfuscate" | "deobfuscate">(null);
const saving = ref(false);
/** 自动寻找：最多 50 轮，逐轮校验块连接处平滑度 */
const MAX_AUTO_ROUNDS = 50;
const autoRunning = ref(false);
const autoPaused = ref(false);
const autoCancel = ref(false);
const autoRound = ref(0);
const autoMessage = ref("");
/** 上次置换耗时（ms） */
const lastDuration = ref<number | null>(null);
const dragOver = ref(false);

const pixelCount = ref(0);

function getPerm(w: number, h: number): Uint32Array {
  const key = `${w}x${h}`;
  if (permCache?.key === key) return permCache.perm;
  const perm = buildPermutation(w, h);
  permCache = { key, perm, connections: buildConnectionMap(perm) };
  return perm;
}

function getConnections(w: number, h: number): GilbertConnectionMap {
  const key = `${w}x${h}`;
  if (permCache?.key === key) return permCache.connections;
  const perm = getPerm(w, h);
  const connections = buildConnectionMap(perm);
  permCache = { key, perm, connections };
  return connections;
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
  if (!imageData.value || processing.value || autoRunning.value) return;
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

/** 逐轮推进搜索；命中骤降时暂停并内联等待用户选择，不弹框遮挡图片 */
async function runAutoSearch() {
  autoPaused.value = false;
  while (autoRound.value < MAX_AUTO_ROUNDS) {
    if (autoCancel.value) break;
    await nextPaint();
    const data = imageData.value;
    if (!data) break;
    const perm = getPerm(data.width, data.height);
    const connections = getConnections(data.width, data.height);
    const baseline = connectionSmoothness(data, connections);
    const step = searchStep(data, perm, connections, baseline);
    imageData.value = step.next;
    autoRound.value++;
    renderCanvas();
    if (step.found) {
      autoPaused.value = true;
      autoMessage.value = `第 ${autoRound.value} 轮检测到疑似正常，请选择误判继续或结束`;
      return;
    }
  }
  if (!autoPaused.value) {
    autoRunning.value = false;
    autoMessage.value = autoCancel.value
      ? `已手动停止（第 ${autoRound.value} 轮）`
      : `已跑满 ${MAX_AUTO_ROUNDS} 轮，未确认正常`;
  }
}

/** 自动寻找正常图：先探测当前是否已正常，再逐轮搜索 */
async function autoFind() {
  if (!imageData.value || processing.value || autoRunning.value) return;
  autoRunning.value = true;
  autoPaused.value = false;
  autoCancel.value = false;
  autoRound.value = 0;
  autoMessage.value = "";
  const t0 = performance.now();
  try {
    const initial = imageData.value;
    const perm = getPerm(initial.width, initial.height);
    const connections = getConnections(initial.width, initial.height);
    const initialScore = connectionSmoothness(initial, connections);
    const probe = obfuscateImageData(initial, perm);
    const probeScore = connectionSmoothness(probe, connections);
    if (initialScore < probeScore * NORMAL_DROP_RATIO) {
      autoMessage.value = "当前已是正常图，无需寻找";
      autoRunning.value = false;
      return;
    }
    await runAutoSearch();
  } finally {
    if (!autoPaused.value) autoRunning.value = false;
    lastDuration.value = Math.round(performance.now() - t0);
  }
}

/** 用户判定为误判：从当前图片继续找，仍受 50 轮上限约束 */
function continueAutoSearch() {
  if (!autoPaused.value) return;
  autoPaused.value = false;
  autoMessage.value = "";
  void runAutoSearch();
}

/** 用户确认结束：保留当前图片并退出自动寻找 */
function endAutoSearch() {
  autoPaused.value = false;
  autoCancel.value = true;
  autoRunning.value = false;
  autoMessage.value = `已结束（第 ${autoRound.value} 轮）`;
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
            class="absolute inset-3 z-10 rounded-[3px] border-2 border-dashed border-sakura bg-sakura-light/20 flex items-center justify-center pointer-events-none"
          >
            <span class="text-sakura-deep font-bold text-sm bg-white/70 px-4 py-2 rounded-full"
              >松开替换当前图片</span
            >
          </div>
          <canvas
            ref="canvasEl"
            class="max-w-full max-h-[56vh] object-contain rounded-[3px]"
            :alt="imageInfo?.name"
          />
        </div>

        <!-- 操作栏 -->
        <div class="glass-card !hover:translate-y-0 px-5 py-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2 rounded-[3px] text-sm font-bold text-ink bg-white/60 hover:bg-white/80 border border-gold-line transition-colors"
            :disabled="processing !== null || saving || autoRunning"
            @click="fileInputEl?.click()"
          >
            <RefreshCw class="w-4 h-4" />
            重新选择
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-[3px] text-sm font-bold text-white bg-sakura hover:bg-sakura-deep shadow-sakura-glow transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="processing !== null || saving || autoRunning"
            @click="applyPermutation(false)"
          >
            <Loader2 v-if="processing === 'obfuscate'" class="w-4 h-4 animate-spin" />
            <Shuffle v-else class="w-4 h-4" />
            {{ processing === "obfuscate" ? "下一轮中..." : "下一轮" }}
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-[3px] text-sm font-bold text-white bg-sky hover:bg-sky/85 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="processing !== null || saving || autoRunning"
            @click="applyPermutation(true)"
          >
            <Loader2 v-if="processing === 'deobfuscate'" class="w-4 h-4 animate-spin" />
            <ShuffleIcon v-else class="w-4 h-4" />
            {{ processing === "deobfuscate" ? "上一轮中..." : "上一轮" }}
          </button>

          <!-- 自动寻找独立成列：检测到停止时原地选择，不弹框遮挡图片 -->
          <div class="flex flex-col gap-2">
            <button
              type="button"
              class="inline-flex items-center justify-center gap-2 px-5 py-2 rounded-[3px] text-sm font-bold text-white bg-violet-600 hover:bg-violet-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="processing !== null || saving || autoRunning"
              @click="autoFind"
            >
              <Loader2 v-if="autoRunning && !autoPaused" class="w-4 h-4 animate-spin" />
              <Search v-else class="w-4 h-4" />
              {{
                autoRunning
                  ? autoPaused
                    ? `已暂停 ${autoRound}/${MAX_AUTO_ROUNDS}`
                    : `寻找中 ${autoRound}/${MAX_AUTO_ROUNDS}`
                  : "自动寻找"
              }}
            </button>

            <button
              v-if="autoRunning && !autoPaused"
              type="button"
              class="inline-flex items-center justify-center gap-2 px-4 py-1.5 rounded-[3px] text-xs font-bold text-ink bg-white/60 hover:bg-white/80 border border-gold-line transition-colors"
              @click="autoCancel = true"
            >
              停止寻找
            </button>

            <div v-if="autoPaused" class="flex gap-2">
              <button
                type="button"
                class="inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-[3px] text-xs font-bold text-white bg-violet-600 hover:bg-violet-700 transition-colors"
                @click="continueAutoSearch"
              >
                误判继续
              </button>
              <button
                type="button"
                class="inline-flex items-center justify-center gap-2 px-3 py-1.5 rounded-[3px] text-xs font-bold text-ink bg-white/60 hover:bg-white/80 border border-gold-line transition-colors"
                @click="endAutoSearch"
              >
                结束
              </button>
            </div>
          </div>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-5 py-2 rounded-[3px] text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="processing !== null || saving || autoRunning"
            @click="saveCurrent"
          >
            <Loader2 v-if="saving" class="w-4 h-4 animate-spin" />
            <Save v-else class="w-4 h-4" />
            {{ saving ? "保存中..." : "保存到 COS" }}
          </button>

          <!-- 图像信息 -->
          <div class="ml-auto text-xs text-ink-dim flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="font-mono">{{ imageInfo?.width }}×{{ imageInfo?.height }}</span>
            <span>{{ pixelCount.toLocaleString() }} 像素</span>
            <span v-if="lastDuration !== null" class="text-sakura-deep font-medium"
              >上次操作 {{ lastDuration }}ms</span
            >
            <span v-if="autoMessage" class="text-sakura-deep font-medium">{{ autoMessage }}</span>
          </div>
        </div>

        <!-- 说明 -->
        <p class="text-[11px] leading-relaxed text-ink-dim px-1">
          每点一次，全部像素沿 Gilbert
          曲线整体移位一轮（黄金比例步长）。「下一轮」＝通用工具的「混淆」，「上一轮」＝「解混淆」，与它们逐像素兼容、可互解；
          两者互为逆操作，可链式执行（点 N 次下一轮需点 N 次上一轮还原）；
          「自动寻找」最多跑 50
          轮，每轮检查块连接处色差是否骤降，检测到停止时在按钮列原地选误判继续或结束，不弹框遮挡图片，也可随时手动停止；
          保存导出为无损 PNG。对 JPEG 等有损格式来源的图片会有轻微色差。
        </p>
      </div>

      <input ref="fileInputEl" type="file" accept="image/*" class="hidden" @change="onFileChange">
    </section>

    <!-- ============ 已保存列表 ============ -->
    <section>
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
