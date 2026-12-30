<script setup lang="ts">
import {
  Copy,
  Download,
  Film,
  FolderOpen,
  History,
  Image,
  Maximize,
  Minus,
  Plus,
} from "@lucide/vue";
import { useDocumentVisibility, useElementSize } from "@vueuse/core";
import { computed, inject, nextTick, onBeforeUnmount, type Ref, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { errorMessage, fetchArtifactSource } from "@/api";
import ArtifactSource from "@/components/artifact/ArtifactSource.vue";
import MediaHistoryList from "@/components/artifact/MediaHistoryList.vue";
import { useRecentMedia } from "@/components/artifact/useRecentMedia";
import AppButton from "@/components/base/AppButton.vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { useWindowCommands } from "@/composables/useWindowCommands";
import {
  downloadFile,
  downloadMessage,
  downloadRegisteredImage,
  revealDownload,
  type SavedDownload,
} from "@/lib/fileDownload";
import { copyImagePixels, type ImageClipboardFeedback } from "@/lib/imageClipboard";
import { useMediaHistory } from "@/lib/mediaHistory";
import { forgetMediaWindow, mediaFor, modelImagePreview, viewerSource } from "@/lib/mediaViewer";

const isVideo = useRoute().path === "/video";
const label = isVideo ? "视频播放器" : "图片查看器";
const kind = isVideo ? "video" : "image";
const artifact = mediaFor(kind);
const { history, remember } = useMediaHistory(kind);
const generated = computed(() => (isVideo ? undefined : modelImagePreview.value));
const hasMedia = computed(() => !!artifact.value || !!generated.value);
const title = computed(() => artifact.value?.title ?? generated.value?.filename);
const mediaUrl = computed(() =>
  isVideo ? artifact.value?.fileUrl : (generated.value?.objectUrl ?? artifact.value?.previewUrl),
);
const requestWindow = useWindowCommands();
const video = ref<HTMLVideoElement>();
const image = ref<HTMLImageElement>();
const imageActionFeedback = ref<ImageClipboardFeedback>();
const downloading = ref(false);
const savedDownload = ref<SavedDownload>();
let imageActionGeneration = 0;

function resetImageAction() {
  imageActionGeneration++;
  savedDownload.value = undefined;
  imageActionFeedback.value = undefined;
}

async function copyCurrentImage() {
  const target = image.value;
  const generation = ++imageActionGeneration;
  imageActionFeedback.value = undefined;
  const feedback = await copyImagePixels(target);
  if (generation === imageActionGeneration && target === image.value)
    imageActionFeedback.value = feedback;
}
const visible = inject<Ref<boolean>>("v5WindowVisible", ref(true));
const page = useDocumentVisibility();
const ready = ref(false);
const failed = ref(false);
const attempt = ref(0);
const { historyError, historyBusy, autoPlay, openHistory, cancel } = useRecentMedia(kind);

function pause() {
  video.value?.pause();
}
watch([visible, page], ([shown, state]) => {
  if (!shown || state === "hidden") pause();
});
onBeforeUnmount(pause);

function showHistory() {
  cancel();
  pause();
  forgetMediaWindow(isVideo ? "/video" : "/images");
}

function videoLoaded() {
  const item = artifact.value;
  ready.value = true;
  if (!item) return;
  remember(item);
  if (autoPlay.value !== item.id) return;
  autoPlay.value = "";
  if (visible.value && page.value !== "hidden") void video.value?.play().catch(() => {});
}

const imageMenu = computed<ContextAction[]>(() => [
  {
    id: "copy-image",
    label: "复制图片",
    icon: Copy,
    disabled: !ready.value || failed.value,
    select: copyCurrentImage,
  },
  {
    id: "fit",
    separatorBefore: true,
    label: "适合窗口",
    icon: Maximize,
    disabled: zoom.value === null,
    select: () => {
      zoom.value = null;
    },
  },
  {
    id: "original",
    label: "原始大小",
    icon: Image,
    disabled: zoom.value === 1,
    select: () => {
      zoom.value = 1;
    },
  },
  { id: "history", label: "最近记录", icon: History, separatorBefore: true, select: showHistory },
]);
async function downloadCurrentImage() {
  if (downloading.value) return;
  const output = generated.value;
  const item = artifact.value;
  const registered = item && viewerSource(item);
  const filename = output?.filename ?? item?.path.split("/").at(-1);
  if (!filename || (!output && registered?.kind !== "image")) return;
  const generation = ++imageActionGeneration;
  imageActionFeedback.value = undefined;
  downloading.value = true;
  try {
    const result = output
      ? await downloadFile(filename, output.blob)
      : registered && item
        ? await downloadRegisteredImage(registered.project, item.id)
        : undefined;
    if (result && generation === imageActionGeneration) {
      savedDownload.value = result;
      imageActionFeedback.value = { message: downloadMessage(result), failed: false };
    }
  } catch (error) {
    if (generation === imageActionGeneration)
      imageActionFeedback.value = {
        message: error instanceof Error ? error.message : "下载失败",
        failed: true,
      };
  } finally {
    downloading.value = false;
  }
}
async function showDownload() {
  if (!savedDownload.value) return;
  try {
    await revealDownload(savedDownload.value);
  } catch (error) {
    imageActionFeedback.value = {
      message: error instanceof Error ? error.message : "无法打开位置",
      failed: true,
    };
  }
}
function openStudio() {
  requestWindow({ type: "open", target: "/studio" });
}

const stage = ref<HTMLElement>();
const { width, height } = useElementSize(stage);
const natural = ref({ width: 0, height: 0 });
const zoom = ref<number | null>(null);
const scale = computed(
  () =>
    zoom.value ??
    Math.min(1, width.value / natural.value.width, height.value / natural.value.height),
);
const imageStyle = computed(() =>
  zoom.value === null ? undefined : { width: `${natural.value.width * zoom.value}px` },
);

function loaded(event: Event) {
  const image = event.currentTarget;
  if (!(image instanceof HTMLImageElement)) return;
  natural.value = { width: image.naturalWidth, height: image.naturalHeight };
  ready.value = true;
  if (artifact.value) remember(artifact.value);
}

function adjust(factor: number) {
  zoom.value = Math.min(8, Math.max(0.01, scale.value * factor));
}

// 滚轮以指针位置为锚点缩放：缩放后调整滚动位置，让指针下的图像内容保持不动
async function handleWheel(event: WheelEvent) {
  if (!ready.value || !natural.value.width || event.deltaY === 0) return;
  event.preventDefault();
  const el = stage.value;
  const oldScale = scale.value;
  const rect = el?.getBoundingClientRect();
  const px = rect ? event.clientX - rect.left : 0;
  const py = rect ? event.clientY - rect.top : 0;
  const imageX =
    (el?.scrollLeft ?? 0) + px - Math.max(0, (width.value - natural.value.width * oldScale) / 2);
  const imageY =
    (el?.scrollTop ?? 0) + py - Math.max(0, (height.value - natural.value.height * oldScale) / 2);
  adjust(event.deltaY < 0 ? 1.25 : 0.8);
  await nextTick();
  if (!el) return;
  const newScale = scale.value;
  const ratio = newScale / oldScale;
  const offsetX = Math.max(0, (width.value - natural.value.width * newScale) / 2);
  const offsetY = Math.max(0, (height.value - natural.value.height * newScale) / 2);
  el.scrollLeft = Math.max(0, offsetX + imageX * ratio - px);
  el.scrollTop = Math.max(0, offsetY + imageY * ratio - py);
}

const showSource = ref(false);
const source = ref<string | null>(null);
const sourceError = ref("");
const copyError = ref(false);
const { copy, copied, text, isSupported } = useDesktopClipboard();
const didCopy = computed(() => copied.value && text.value === source.value);
async function copySource() {
  if (source.value === null) return;
  copyError.value = false;
  try {
    if (!(await copy(source.value))) throw new Error("复制失败");
  } catch {
    copyError.value = true;
  }
}

function retry() {
  resetImageAction();
  ready.value = false;
  failed.value = false;
  attempt.value++;
}

watch(showSource, resetImageAction);

watch([artifact, generated], () => {
  pause();
  showSource.value = false;
  copyError.value = false;
  source.value = null;
  zoom.value = null;
  retry();
});

watch([showSource, artifact, attempt], async ([show, item], _, cleanup) => {
  sourceError.value = "";
  if (!show || item?.kind !== "svg" || source.value !== null) return;
  if (!item.fileUrl) {
    sourceError.value = "源码不可用。";
    return;
  }
  const request = new AbortController();
  cleanup(() => request.abort());
  try {
    const data = await fetchArtifactSource(item.fileUrl, request.signal);
    if (!request.signal.aborted) source.value = data;
  } catch (error) {
    if (!request.signal.aborted) sourceError.value = errorMessage(error);
  }
});

const failure = computed(() => {
  if (showSource.value) return sourceError.value;
  if (!mediaUrl.value) return "文件尚未保存或已不可用。";
  if (!failed.value) return "";
  if (isVideo) return "无法播放此视频，文件可能已失效或编码不受支持。";
  return artifact.value?.kind === "svg"
    ? "图片无法显示，可切换到源码查看。"
    : "图片无法显示，请检查文件是否完整。";
});
const status = computed(() => {
  if (failure.value) return "加载失败";
  if (showSource.value) return source.value === null ? "正在读取源码…" : "SVG 源码";
  if (!ready.value) return "正在加载…";
  return isVideo ? "MP4" : `${natural.value.width} × ${natural.value.height}`;
});
</script>

<template>
  <AppWorkspace :label="label" :scroll="false">
    <template #toolbar>
      <component :is="isVideo ? Film : Image" :size="16" aria-hidden="true" />
      <span class="min-w-12 flex-1 truncate text-sm font-medium" :title="title">
        {{ title || label }}
      </span>
      <AppButton v-if="hasMedia" variant="ghost" size="sm" @click="showHistory"
        ><History :size="14" />最近记录</AppButton
      >
      <fieldset v-if="artifact?.kind === 'svg'" class="segmented">
        <legend class="sr-only">SVG 查看方式</legend>
        <button
          type="button"
          class="segment"
          :aria-pressed="!showSource"
          @click="showSource = false"
        >
          图像
        </button>
        <button type="button" class="segment" :aria-pressed="showSource" @click="showSource = true">
          源码
        </button>
      </fieldset>
      <button
        v-if="showSource && source !== null && isSupported"
        type="button"
        class="btn-quiet"
        @click="copySource"
      >
        <Copy :size="14" aria-hidden="true" />
        {{ didCopy ? "已复制" : "复制源码" }}
      </button>
      <div v-if="!isVideo && !showSource && ready && !failure" class="flex items-center gap-1">
        <button
          type="button"
          class="shell-control"
          aria-label="缩小"
          :disabled="scale <= 0.01"
          @click="adjust(0.8)"
        >
          <Minus :size="15" />
        </button>
        <AppContextMenu label="图片查看操作" :items="imageMenu">
          <button
            type="button"
            class="min-w-12 text-xs tabular-nums"
            title="原始大小"
            @click="zoom = 1"
          >
            {{ Math.round(scale * 100) }}%
          </button>
        </AppContextMenu>
        <button
          type="button"
          class="shell-control"
          aria-label="放大"
          :disabled="scale >= 8"
          @click="adjust(1.25)"
        >
          <Plus :size="15" />
        </button>
        <button
          type="button"
          class="shell-control"
          aria-label="适应窗口"
          title="适应窗口"
          :aria-pressed="zoom === null"
          @click="zoom = null"
        >
          <Maximize :size="15" />
        </button>
      </div>
      <AppButton
        v-if="!isVideo && (artifact?.fileUrl || generated)"
        variant="ghost"
        size="sm"
        class="shrink-0"
        aria-label="下载原图"
        :disabled="downloading"
        @click="downloadCurrentImage"
      >
        <Download :size="14" aria-hidden="true" />{{ downloading ? "正在下载" : "下载原图" }}
      </AppButton>
      <AppButton
        v-if="savedDownload"
        variant="ghost"
        size="sm"
        title="打开下载文件位置"
        @click="showDownload"
        ><FolderOpen :size="14" />位置</AppButton
      >
      <a
        v-if="isVideo && artifact?.fileUrl"
        :href="artifact.fileUrl"
        download
        class="shell-control"
        aria-label="下载原文件"
        title="下载原文件"
      >
        <Download :size="15" />
      </a>
    </template>

    <MediaHistoryList
      v-if="!hasMedia"
      :is-video="isVideo"
      :history="history"
      :history-error="historyError"
      :history-busy="historyBusy"
      @open="openHistory"
      @studio="openStudio"
    />
    <div
      v-else-if="failure"
      class="flex h-full flex-col items-center justify-center gap-3 p-4 text-sm text-ink-soft"
    >
      <p role="alert">{{ failure }}</p>
      <button type="button" class="btn-quiet" @click="retry">重新加载</button>
    </div>
    <div v-else-if="showSource" class="flex h-full flex-col">
      <ArtifactSource v-if="source !== null" :source="source" language="svg" />
      <p v-else class="m-auto text-sm text-ink-soft">正在读取源码…</p>
    </div>
    <!-- biome-ignore lint/a11y/useMediaCaption: 用户原始视频没有单独登记的字幕，不伪造字幕。 -->
    <video
      v-else-if="isVideo && mediaUrl && artifact"
      :key="`${mediaUrl}:${attempt}`"
      ref="video"
      :src="mediaUrl"
      :aria-label="artifact.title"
      class="block h-full w-full bg-black object-contain"
      controls
      playsinline
      preload="metadata"
      @loadedmetadata="videoLoaded"
      @error="failed = true"
    >
      此浏览器不支持视频播放。
    </video>
    <div
      v-else-if="mediaUrl"
      :key="`${mediaUrl}:${attempt}`"
      ref="stage"
      class="flex h-full overflow-auto overscroll-contain bg-paper-deep/55"
      @wheel="handleWheel"
    >
      <AppContextMenu label="图片查看操作" :items="imageMenu">
        <img
          ref="image"
          :src="mediaUrl"
          :alt="title ?? label"
          class="m-auto h-auto shrink-0 object-contain"
          :class="zoom === null ? 'max-h-full max-w-full' : 'max-w-none'"
          :style="imageStyle"
          @load="loaded"
          @error="failed = true"
        >
      </AppContextMenu>
    </div>
    <template v-if="hasMedia" #status>
      <span class="min-w-0 flex-1 truncate" :title="artifact?.path">{{
        artifact?.path ??
        (savedDownload ? "本次模型输出 · 已下载副本" : "本次模型输出 · 未保存为文件")
      }}</span>
      <span
        role="status"
        class="min-w-0 truncate"
        :title="imageActionFeedback?.message"
        :class="{ 'text-ochre': imageActionFeedback?.failed }"
        >{{
          showSource && copyError
            ? "复制失败，请手动选择源码"
            : (imageActionFeedback?.message ?? status)
        }}</span
      >
    </template>
  </AppWorkspace>
</template>
