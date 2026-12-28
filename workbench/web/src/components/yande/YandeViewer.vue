<script setup lang="ts">
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Heart,
  Info,
  Minus,
  Plus,
  X,
} from "@lucide/vue";
import type { GalleryPost } from "@shared/yande";
import { useEventListener } from "@vueuse/core";
import { computed, inject, onMounted, type Ref, ref, watch } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import WorkbenchLink from "@/components/base/WorkbenchLink.vue";
import YandeCompareControl from "@/components/yande/YandeCompareControl.vue";
import {
  comparisonImage,
  comparisonPost,
  fitImage,
  previewURL,
  type Transform,
  zoomAt,
} from "@/lib/yande";
import type { SaveOptions, SaveTarget } from "@/lib/yandeSave";

const props = defineProps<{
  post: GalleryPost;
  posts: GalleryPost[];
  thumbnail?: string;
  count: number;
  index: number;
  favorite: boolean;
  shortcut: SaveOptions["shortcut"];
}>();
const emit = defineEmits<{
  change: [index: number];
  close: [];
  tag: [tag: string];
  favorite: [];
  save: [target: SaveTarget];
}>();
const active = inject<Ref<boolean>>("v5WindowActive", ref(true));
const root = ref<HTMLElement>();
const stage = ref<HTMLElement>();
const post = computed(() => props.post);
const info = ref(false);
const original = ref(false);
const fallback = ref(false);
const attempt = ref(0);
const source = computed(() =>
  original.value ? post.value.original : fallback.value ? post.value.thumb : previewURL(post.value),
);
const displaySource = computed(() =>
  source.value === post.value.thumb && props.thumbnail
    ? props.thumbnail
    : source.value
      ? "/api/yande/preview?" +
        new URLSearchParams({ url: source.value, attempt: String(attempt.value) })
      : "",
);
const compareOffset = ref(0);
const comparing = computed(() => compareOffset.value !== 0);
const split = ref(50);
const compareReady = ref(false);
const compareFailed = ref(false);
const compareAttempt = ref(0);
const comparisonBox = ref<HTMLElement>();
const compareImageElement = ref<HTMLImageElement>();
const imageMenuOpen = ref(false);
const compareMenuOpen = ref(false);
const comparePointer = ref<number>();
const compareQuality = computed(() =>
  original.value ? "original" : source.value === post.value.sample ? "sample" : "thumb",
);
const candidate = computed(() => comparisonPost(props.posts, props.index, compareOffset.value));
const comparisonSource = computed(() => comparisonImage(candidate.value, compareQuality.value));
const compareURL = computed(() =>
  comparisonSource.value
    ? "/api/yande/preview?" +
      new URLSearchParams({ url: comparisonSource.value, attempt: String(compareAttempt.value) })
    : "",
);
function chooseOffset(offset: number) {
  if (offset !== 0 && !comparisonPost(props.posts, props.index, offset)) return;
  compareOffset.value = offset;
}
watch(
  () => props.post.id,
  () => chooseOffset(0),
);
watch([compareURL, compareOffset], () => {
  compareReady.value = false;
  compareFailed.value = false;
  comparePointer.value = undefined;
});
function chooseSplit(event: PointerEvent) {
  const box = comparisonBox.value?.getBoundingClientRect();
  if (box?.width)
    split.value = Math.max(0, Math.min(100, ((event.clientX - box.left) / box.width) * 100));
}
function startSplit(event: PointerEvent) {
  if (event.button !== 0) return;
  comparePointer.value = event.pointerId;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  chooseSplit(event);
}
function moveSplit(event: PointerEvent) {
  if (comparePointer.value === event.pointerId) chooseSplit(event);
}
function splitKey(event: KeyboardEvent) {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  event.stopPropagation();
  split.value = Math.max(0, Math.min(100, split.value + (event.key === "ArrowLeft" ? -2 : 2)));
}
const originalSize = computed(() => {
  const size = post.value.fileSize;
  if (!size || !Number.isFinite(size) || size <= 0) return "";
  return size >= 1024 * 1024
    ? (size / (1024 * 1024)).toFixed(2) + " MiB"
    : (size / 1024).toFixed(1) + " KiB";
});
const failed = ref(false);
const image = ref<HTMLImageElement>();
const copyFeedback = ref<{ message: string; failed: boolean }>();
watch([displaySource, compareURL], () => {
  copyFeedback.value = undefined;
});
function copyMenu(el: HTMLImageElement | undefined, available: boolean): ContextAction[] {
  return [
    {
      id: "copy-image",
      label: "复制图片",
      icon: Copy,
      disabled: !available,
      select: () => void copyShownImage(el),
    },
  ];
}
const baseImageMenu = computed(() => copyMenu(image.value, !!image.value));
const compareImageMenu = computed(() => copyMenu(compareImageElement.value, compareReady.value));

async function copyShownImage(el: HTMLImageElement | undefined) {
  copyFeedback.value = undefined;
  if (!el?.isConnected || !el.naturalWidth || !el.naturalHeight) {
    copyFeedback.value = { message: "图片尚未加载完成", failed: true };
    return;
  }
  if (!navigator.clipboard?.write || typeof ClipboardItem !== "function") {
    copyFeedback.value = { message: "当前环境不支持复制图片，请使用保存", failed: true };
    return;
  }
  const { naturalWidth: width, naturalHeight: height } = el;
  if (width * height > 64 * 1024 * 1024 || Math.max(width, height) > 16384) {
    copyFeedback.value = { message: "图片过大，请使用保存", failed: true };
    return;
  }
  try {
    // 按已解码图片的原始像素复制，不受缩放、裁切和差分分割线影响。
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw Error("无法读取图片像素");
    context.drawImage(el, 0, 0);
    // 在菜单点击的授权窗口内调用 write；PNG 编码由 ClipboardItem 异步等待。
    const png = new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (blob) resolve(blob);
        else reject(Error("图片编码失败"));
      }, "image/png");
    });
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    copyFeedback.value = { message: "已复制图片", failed: false };
  } catch {
    copyFeedback.value = { message: "复制图片失败，请重试或使用保存", failed: true };
  }
}
const view = ref<Transform>({ x: 0, y: 0, scale: 1 });
const transform = computed(
  () =>
    `translate(-50%,-50%) translate(${view.value.x}px,${view.value.y}px) scale(${view.value.scale})`,
);
const rating = computed(
  () => ({ s: "全年龄", q: "可能敏感", e: "成人" })[post.value.rating] ?? "未分级",
);
const tags = computed(() => post.value.tags.split(/\s+/).filter(Boolean));
const drag = ref<{ pointer: number; x: number; y: number; start: Transform; swipe: boolean }>();

function fit() {
  const el = image.value;
  const box = stage.value;
  if (!el || !box) return;
  view.value = fitImage(el.naturalWidth, el.naturalHeight, box.clientWidth, box.clientHeight);
}
function oneToOne() {
  view.value = { x: 0, y: 0, scale: 1 };
}
function reset() {
  drag.value = undefined;
  image.value = undefined;
  failed.value = false;
  oneToOne();
}
watch(
  () => props.post.id,
  () => {
    original.value = false;
    fallback.value = false;
    reset();
  },
);
watch([source, displaySource, attempt], reset);
function ready(event: Event) {
  const el = event.target as HTMLImageElement;
  if (!el.isConnected) return;
  image.value = el;
  fit();
}
function failImage() {
  if (!original.value && post.value.thumb && source.value !== post.value.thumb)
    fallback.value = true;
  else failed.value = true;
}
function onFailure(event: Event) {
  if ((event.target as HTMLImageElement).isConnected) failImage();
}
function move(step: number) {
  const next = props.index + step;
  if (next >= 0 && next < props.count) emit("change", next);
}
function zoom(factor: number) {
  if (image.value) view.value = zoomAt(view.value, factor);
}
function wheel(event: WheelEvent) {
  if (!image.value || !event.deltaY || !stage.value) return;
  const rect = stage.value.getBoundingClientRect();
  const amount = event.deltaY * (event.deltaMode === 0 ? 1 : 16);
  view.value = zoomAt(
    view.value,
    Math.exp(-Math.max(-240, Math.min(240, amount)) * 0.002),
    event.clientX - rect.left - rect.width / 2,
    event.clientY - rect.top - rect.height / 2,
  );
}
function saveShown() {
  if (image.value && source.value) emit("save", { id: post.value.id, url: source.value });
}
function down(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || !stage.value || !image.value) return;
  const box = stage.value;
  const el = image.value;
  if (event.getModifierState(props.shortcut)) {
    const bounds = el.getBoundingClientRect();
    if (
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom
    )
      saveShown();
    return;
  }
  const swipe =
    event.pointerType === "touch" &&
    el.naturalWidth * view.value.scale <= box.clientWidth + 1 &&
    el.naturalHeight * view.value.scale <= box.clientHeight + 1;
  drag.value = {
    pointer: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    start: view.value,
    swipe,
  };
  box.setPointerCapture(event.pointerId);
}
function pan(event: PointerEvent) {
  const d = drag.value;
  if (!d || event.pointerId !== d.pointer || d.swipe) return;
  view.value = {
    ...d.start,
    x: d.start.x + event.clientX - d.x,
    y: d.start.y + event.clientY - d.y,
  };
}
function up(event: PointerEvent) {
  const d = drag.value;
  if (!d || d.pointer !== event.pointerId) return;
  drag.value = undefined;
  const dx = event.clientX - d.x;
  if (d.swipe && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(event.clientY - d.y) * 1.5)
    move(dx < 0 ? 1 : -1);
}
onMounted(() => root.value?.focus({ preventScroll: true }));
useEventListener(window, "keydown", (event) => {
  if (active.value && event.altKey && event.shiftKey && event.code === "KeyS" && !event.repeat) {
    event.preventDefault();
    saveShown();
    return;
  }
  if (
    !active.value ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    event.defaultPrevented ||
    event.target instanceof HTMLInputElement
  )
    return;
  switch (event.key) {
    case "Escape":
      emit("close");
      break;
    case "ArrowLeft":
      move(-1);
      break;
    case "ArrowRight":
      move(1);
      break;
    case "0":
      fit();
      break;
    case "+":
    case "=":
      zoom(1.25);
      break;
    case "-":
      zoom(0.8);
      break;
    default:
      return;
  }
  event.preventDefault();
});
</script>
<template>
  <section
    ref="root"
    tabindex="-1"
    class="absolute inset-0 z-10 flex min-h-0 flex-col bg-surface outline-none"
    role="dialog"
    aria-label="图片预览"
    data-yande-viewer
  >
    <header
      class="flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-paper px-2 py-1.5 text-xs"
    >
      <AppButton icon-label="关闭预览" variant="ghost" size="sm" @click="emit('close')"
        ><X :size="16" /></AppButton
      >
      <span class="mr-auto px-1 tabular-nums">{{ index + 1 }} / {{ count }}</span>
      <div class="flex items-center">
        <AppButton size="sm" variant="ghost" icon-label="缩小" :disabled="!image" @click="zoom(0.8)"
          ><Minus :size="14" /></AppButton
        >
        <span class="w-13 text-center tabular-nums">{{
          image ? `${Math.round(view.scale * 100)}%` : "—"
        }}</span>
        <AppButton
          size="sm"
          variant="ghost"
          icon-label="放大"
          :disabled="!image"
          @click="zoom(1.25)"
          ><Plus :size="14" /></AppButton
        >
      </div>
      <AppButton size="sm" :disabled="!image" @click="fit">自适应</AppButton>
      <AppButton size="sm" title="按当前图片像素 1:1 居中显示" :disabled="!image" @click="oneToOne"
        >原图大小</AppButton
      >
      <AppButton
        size="sm"
        variant="primary"
        :disabled="!post.original"
        @click="original = !original"
        >{{
          original ? "返回预览" : originalSize ? "查看原图 · " + originalSize : "查看原图"
        }}</AppButton
      >
      <YandeCompareControl
        :value="compareOffset"
        :index="index"
        :count="count"
        @change="chooseOffset"
      />
      <AppButton
        size="sm"
        :icon-label="original ? '保存原图' : '保存当前预览'"
        :disabled="!image"
        @click="saveShown"
      >
        <Download :size="15" />
      </AppButton>
      <AppButton size="sm" icon-label="作品信息" :aria-pressed="info" @click="info = !info"
        ><Info :size="15" /></AppButton
      >
      <AppButton
        size="sm"
        :icon-label="favorite ? '取消收藏' : '收藏'"
        :aria-pressed="favorite"
        @click="emit('favorite')"
      >
        <Heart :size="16" :class="favorite ? 'fill-rose-500 text-rose-500' : ''" />
      </AppButton>
    </header>
    <div class="relative min-h-0 flex-1 overflow-hidden bg-[#151520]">
      <div
        ref="stage"
        role="application"
        aria-label="图片画布，滚轮缩放、拖动平移、双击自适应"
        class="absolute inset-0 touch-none overflow-hidden select-none"
        :class="drag ? 'cursor-grabbing' : 'cursor-grab'"
        @pointerdown.stop.prevent="down"
        @pointermove="pan"
        @pointerup="up"
        @pointercancel="drag = undefined"
        @lostpointercapture="drag = undefined"
        @wheel.stop.prevent="wheel"
        @dblclick="fit"
      >
        <AppContextMenu
          v-if="displaySource && !failed"
          :key="[index, source, attempt].join(':')"
          v-model:open="imageMenuOpen"
          label="图片操作"
          :items="baseImageMenu"
        >
          <button
            type="button"
            class="absolute top-1/2 left-1/2 w-max origin-center"
            :style="{
              transform,
              maxWidth: image ? 'none' : '100%',
              maxHeight: image ? 'none' : '100%',
            }"
            @click="!$event.detail && (imageMenuOpen = true)"
          >
            <img
              :src="displaySource"
              :alt="`作品 ${post.id}`"
              referrerpolicy="no-referrer"
              draggable="false"
              class="block"
              :class="image ? 'max-h-none max-w-none' : 'max-h-full max-w-full'"
              @load="ready"
              @error="onFailure"
            >
          </button>
        </AppContextMenu>
        <div
          v-if="comparing && image && compareURL"
          ref="comparisonBox"
          class="pointer-events-none absolute top-1/2 left-1/2 origin-center"
          :style="{
            transform,
            width: image.naturalWidth + 'px',
            height: image.naturalHeight + 'px',
          }"
        >
          <AppContextMenu
            :key="compareURL"
            v-model:open="compareMenuOpen"
            label="对比图片操作"
            :items="compareImageMenu"
          >
            <button
              type="button"
              class="pointer-events-auto absolute inset-0"
              :style="{
                clipPath: 'inset(0 0 0 ' + split + '%)',
                visibility: compareReady ? 'visible' : 'hidden',
              }"
              @click="!$event.detail && (compareMenuOpen = true)"
            >
              <img
                ref="compareImageElement"
                :src="compareURL"
                :alt="candidate ? '对比作品 ' + candidate.id : '对比图'"
                referrerpolicy="no-referrer"
                draggable="false"
                class="h-full w-full max-w-none object-contain"
                @load="compareReady = true"
                @error="compareFailed = true"
              >
            </button>
          </AppContextMenu>
          <div
            v-if="compareReady"
            role="slider"
            tabindex="0"
            aria-label="差分对比分割线"
            :aria-valuenow="Math.round(split)"
            aria-valuemin="0"
            aria-valuemax="100"
            class="pointer-events-auto absolute inset-y-0 cursor-ew-resize touch-none"
            :style="{
              left: split + '%',
              width: 24 / view.scale + 'px',
              transform: 'translateX(-50%)',
            }"
            @pointerdown.stop.prevent="startSplit"
            @pointermove.stop="moveSplit"
            @pointerup.stop="comparePointer = undefined"
            @pointercancel.stop="comparePointer = undefined"
            @lostpointercapture="comparePointer = undefined"
            @keydown="splitKey"
            @dblclick.stop
          >
            <div
              class="absolute inset-y-0 left-1/2 -translate-x-1/2 bg-white shadow"
              :style="{ width: 2 / view.scale + 'px' }"
            ></div>
            <div
              class="absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white bg-black/50 text-white"
              :style="{
                width: 30 / view.scale + 'px',
                height: 30 / view.scale + 'px',
                fontSize: 14 / view.scale + 'px',
              }"
            >
              ↔
            </div>
          </div>
        </div>
      </div>
      <div
        v-if="!image"
        role="status"
        class="pointer-events-none absolute inset-0 grid place-content-center justify-items-center gap-3 px-12 text-center text-sm text-white/80"
      >
        <template v-if="failed || !source">
          {{ source ? "图片加载失败" : "没有可用的预览图" }}
          <AppButton v-if="source" class="pointer-events-auto" size="sm" @click="attempt++"
            >重试</AppButton
          >
        </template>
        <template v-else>{{
          original ? "正在加载原图…" + (originalSize ? " " + originalSize : "") : "正在加载预览…"
        }}</template>
      </div>
      <AppButton
        class="absolute top-1/2 left-2 -translate-y-1/2"
        icon-label="上一张"
        :disabled="index === 0"
        @click="move(-1)"
        ><ChevronLeft :size="19" /></AppButton
      >
      <AppButton
        class="absolute top-1/2 right-2 -translate-y-1/2"
        icon-label="下一张"
        :disabled="index === count - 1"
        @click="move(1)"
        ><ChevronRight :size="19" /></AppButton
      >
      <aside
        v-if="info"
        :key="post.id"
        class="absolute inset-y-0 right-0 w-80 max-w-full overflow-auto overscroll-contain border-l border-line bg-surface p-3 text-xs"
      >
        <div class="flex items-center gap-2">
          <strong>#{{ post.id }}</strong><span>{{ rating }}</span><span>评分 {{ post.score }}</span>
          <AppButton
            class="ml-auto"
            size="sm"
            variant="ghost"
            icon-label="收起信息"
            @click="info = false"
            ><X :size="15" /></AppButton
          >
        </div>
        <p class="my-2 text-ink-soft">
          原图 {{ post.width }} × {{ post.height
          }}<template v-if="originalSize"> · {{ originalSize }}</template>
        </p>
        <p class="mb-2 text-ink-soft">{{ shortcut }} + 单击保存当前图片，也可按 Alt + Shift + S</p>
        <div class="mb-3 flex gap-3 text-accent">
          <WorkbenchLink :href="`https://yande.re/post/show/${post.id}`" external
            >作品详情 ↗</WorkbenchLink
          >
          <WorkbenchLink v-if="post.source" :href="post.source" external>作品来源 ↗</WorkbenchLink>
        </div>
        <div class="flex flex-wrap gap-1">
          <AppButton
            v-for="tag in tags"
            :key="tag"
            size="sm"
            class="max-w-full"
            @click="emit('tag', tag)"
            ><span class="truncate">{{ tag }}</span></AppButton
          >
        </div>
      </aside>
    </div>
    <footer
      class="flex flex-wrap items-center gap-x-3 border-t border-line px-3 py-1 text-xs text-ink-soft"
    >
      <span
        >{{ original ? "原图" : source === post.thumb ? "缩略图" : "预览图"
        }}<template v-if="original && originalSize"> · {{ originalSize }}</template>
        <template v-if="image">{{ image.naturalWidth }} × {{ image.naturalHeight }}</template></span
      >
      <span v-if="candidate" class="flex items-center gap-1">
        #{{ post.id }} ↔ #{{ candidate.id }}
        <template v-if="!comparisonSource"> · 无同等级图片</template>
        <template v-else-if="compareFailed">
          · 加载失败 <AppButton size="sm" variant="ghost" @click="compareAttempt++">重试</AppButton>
        </template>
        <template v-else-if="!compareReady"> · 加载中…</template>
      </span>
      <span
        v-if="copyFeedback"
        role="status"
        :class="copyFeedback.failed ? 'text-danger' : 'text-accent'"
        >{{
          copyFeedback.message
        }}</span
      >
      <span class="ml-auto">滚轮缩放 · 拖动平移 · 双击适应窗口</span>
    </footer>
  </section>
</template>
