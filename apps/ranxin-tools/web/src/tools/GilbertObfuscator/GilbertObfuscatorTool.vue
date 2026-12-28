<script setup lang="ts">
import {
  Clipboard,
  Download,
  ImageIcon,
  Images,
  Loader2,
  Redo2,
  RefreshCw,
  Save,
  ScanSearch,
  Undo2,
  Upload,
} from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, onMounted, ref } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import ImagePreview from "@/popup/scene-manager/ImagePreview.vue";
import GilbertEditorSidebar from "./components/GilbertEditorSidebar.vue";
import ImageViewport from "./components/ImageViewport.vue";
import SavedImagesPanel from "./components/SavedImagesPanel.vue";
import ScreenshotRecoveryPanel from "./components/ScreenshotRecoveryPanel.vue";
import { useGilbertEditor } from "./composables/useGilbertEditor";
import { useGilbertFiles } from "./composables/useGilbertFiles";
import { type GilbertImage, useGilbertImages } from "./composables/useGilbertImages";
import "./studio.css";

const root = ref<HTMLElement | null>(null);
const viewport = ref<InstanceType<typeof ImageViewport> | null>(null);
const mode = ref<"editor" | "screenshot" | "gallery">("editor");
const toast = useToast();
const { images, loading, savedError, canSaveToCos, refresh, savePng, remove } = useGilbertImages();
const editor = useGilbertEditor();
const {
  imageData,
  original,
  display,
  previousDisplay,
  filename,
  recovered,
  lastDuration,
  canUndo,
  canRedo,
  auto,
} = editor;
const { autoRunning } = auto;
const files = useGilbertFiles({
  root,
  busy: computed(() => editor.busy.value || mode.value === "screenshot"),
  load(data, name) {
    editor.open(data, name);
    mode.value = "editor";
  },
  save: savePng,
});
const { locked, reading, writing, isOverDropZone } = files;
function output(action: "download" | "tray" | "save") {
  if (action === "save" && !canSaveToCos.value) return;
  void files.output(action, viewport.value?.canvas, filename.value);
}
function applyScreenshot(data: ImageData) {
  editor.applyScreenshot(data);
  mode.value = "editor";
}
function openPreview(img: GilbertImage) {
  useFunctionComponent({ component: ImagePreview, props: { urls: [img.cos_url] } });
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
    toast.error(err instanceof Error ? err.message : "删除失败");
  }
}
onMounted(() => {
  void refresh();
});
</script>

<template>
  <div
    ref="root"
    class="gilbert-studio relative flex min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--g-line)]"
  >
    <header
      class="flex min-w-0 shrink-0 flex-wrap items-center gap-2 border-b border-[var(--g-line)] bg-[var(--g-surface)] px-3 py-2"
    >
      <div class="mr-auto flex min-w-0 items-center gap-2">
        <span
          class="grid size-9 shrink-0 place-items-center rounded-md bg-[var(--g-tint)] text-[var(--g-accent)]"
          ><ScanSearch class="size-5" /></span
        >
        <div class="min-w-0">
          <h2 class="text-sm font-semibold tracking-wide">
            GILBERT <span class="font-normal text-[var(--g-muted)]">图片工作站</span>
          </h2>
          <p class="truncate text-[11px] text-[var(--g-muted)]">本地像素处理 · PNG 无损导出</p>
        </div>
      </div>
      <nav class="flex flex-wrap gap-1" aria-label="工作区">
        <button
          type="button"
          class="g-btn"
          :class="mode === 'editor' ? 'g-primary' : 'g-quiet'"
          :aria-pressed="mode === 'editor'"
          :disabled="locked && mode !== 'editor'"
          @click="mode = 'editor'"
        >
          <ImageIcon />编辑
        </button>
        <button
          type="button"
          class="g-btn"
          :class="mode === 'screenshot' ? 'g-primary' : 'g-quiet'"
          :aria-pressed="mode === 'screenshot'"
          :disabled="!imageData || (locked && mode !== 'screenshot')"
          @click="mode = 'screenshot'"
        >
          <ScanSearch />截图还原
        </button>
        <button
          type="button"
          class="g-btn"
          :class="mode === 'gallery' ? 'g-primary' : 'g-quiet'"
          :aria-pressed="mode === 'gallery'"
          :disabled="locked && mode !== 'gallery'"
          @click="mode = 'gallery'"
        >
          <Images />图库 <span class="text-xs opacity-80">{{ images.length }}</span>
        </button>
      </nav>
    </header>
    <div v-if="mode === 'editor'" class="g-editor-page flex min-w-0 flex-col">
      <div class="flex flex-wrap items-center gap-1.5 border-b border-[var(--g-line)] px-3 py-2">
        <button type="button" class="g-btn" :disabled="locked" @click="files.choose">
          <Upload />{{ imageData ? "重新选择" : "打开图片" }}
        </button>
        <button type="button" class="g-btn" :disabled="locked" @click="files.paste">
          <Clipboard />粘贴
        </button>
        <span class="mx-1 h-5 w-px bg-[var(--g-line)]" />
        <button
          type="button"
          class="g-btn g-icon"
          :disabled="locked || !canUndo"
          title="撤销"
          aria-label="撤销"
          @click="editor.moveHistory(false)"
        >
          <Undo2 />
        </button>
        <button
          type="button"
          class="g-btn g-icon"
          :disabled="locked || !canRedo"
          title="重做"
          aria-label="重做"
          @click="editor.moveHistory(true)"
        >
          <Redo2 />
        </button>
        <button
          type="button"
          class="g-btn g-quiet"
          :disabled="locked || !imageData || imageData === original"
          @click="editor.reset"
        >
          <RefreshCw />还原输入
        </button>
        <span class="mr-auto" />
        <button
          type="button"
          class="g-btn"
          :disabled="locked || !imageData"
          @click="output('download')"
        >
          <Download />下载 PNG
        </button>
        <button
          type="button"
          class="g-btn"
          :disabled="locked || !imageData"
          @click="output('tray')"
        >
          <Clipboard />暂存盘
        </button>
        <button
          type="button"
          class="g-btn g-primary"
          :disabled="locked || !imageData || !canSaveToCos"
          :title="!canSaveToCos ? savedError || '正在检查图库服务' : undefined"
          @click="output('save')"
        >
          <Loader2 v-if="writing === 'save'" class="animate-spin" /><Save v-else />保存到 COS
        </button>
      </div>
      <div class="g-workspace">
        <div class="g-editor-preview flex min-w-0 flex-col gap-2 p-3">
          <div
            class="flex min-h-9 flex-wrap items-center justify-between gap-2 text-xs text-[var(--g-muted)]"
          >
            <span class="min-w-0 truncate" :title="filename">{{ filename || "未打开图片" }}</span>
            <span v-if="display" class="font-mono"
              >{{ display.width }} × {{ display.height }} px ·
              {{ (display.width * display.height).toLocaleString() }} 像素</span
            >
          </div>
          <ImageViewport
            ref="viewport"
            :image="display"
            :reference="previousDisplay"
            reference-label="上一张"
            class="g-main-stage border border-[var(--g-line)]"
          >
            <template #empty>
              <button
                type="button"
                class="flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-[var(--g-line)] p-5 text-center"
                :disabled="locked"
                @click="files.choose"
              >
                <Loader2
                  v-if="reading"
                  class="size-10 animate-spin text-[var(--g-accent)]"
                /><Upload v-else class="size-10 text-[var(--g-accent)]" />
                <strong class="text-base">{{
                  reading ? "正在读取图片…" : "打开或拖入图片"
                }}</strong>
                <span class="text-xs text-[var(--g-muted)]"
                  >支持本地文件、剪贴板、工具坞与参考图库</span
                >
              </button>
            </template>
          </ImageViewport>
          <div
            class="flex flex-wrap justify-between gap-1 rounded-md bg-[var(--g-soft)] px-2 py-1.5 text-xs text-[var(--g-muted)]"
          >
            <span>{{
              autoRunning ? "候选预览 · 原图尚未替换" : recovered ? "截图还原结果" : "当前像素"
            }}</span>
            <span v-if="lastDuration !== null" class="font-mono">{{ lastDuration }} ms</span>
          </div>
        </div>
        <GilbertEditorSidebar :editor="editor" :locked="locked" @screenshot="mode = 'screenshot'" />
      </div>
    </div>
    <ScreenshotRecoveryPanel
      v-else-if="mode === 'screenshot' && imageData"
      :source="imageData"
      @close="mode = 'editor'"
      @apply="applyScreenshot"
    />
    <div v-else-if="mode === 'gallery'" class="g-gallery-page p-3">
      <SavedImagesPanel
        :images="images"
        :loading="loading"
        :error="savedError"
        @preview="openPreview"
        @remove="handleRemove"
        @refresh="refresh"
        @open="files.openFile"
      />
    </div>
    <div
      v-if="isOverDropZone && !locked"
      class="pointer-events-none absolute inset-2 z-30 grid place-items-center rounded-md border-2 border-dashed border-[var(--g-accent)] bg-[var(--g-bg)]/80"
    >
      <span class="rounded-md bg-[var(--g-surface)] px-4 py-3 font-semibold text-[var(--g-accent)]"
        >松开导入图片</span
      >
    </div>
    <footer
      class="mt-auto flex shrink-0 flex-wrap gap-x-3 gap-y-1 border-t border-[var(--g-line)] px-3 py-2 text-[11px] text-[var(--g-muted)]"
    >
      <span>图片仅在本地运算，主动保存时才上传。</span
      ><span>已裁掉的像素不能找回；可选择补白或插值。</span>
    </footer>
  </div>
</template>
