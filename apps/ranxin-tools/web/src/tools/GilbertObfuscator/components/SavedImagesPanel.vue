<script setup lang="ts">
import {
  CloudOff,
  Download,
  Expand,
  ImageOff,
  Images,
  Loader2,
  PencilLine,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
} from "@lucide/vue";
import { computed, onScopeDispose, ref, watch } from "vue";
import { sessionVersion } from "@/auth/useAuth";
import { REFERENCE_DRAG_MIME } from "@/composables/useImageDrop";
import { fetchSavedPng } from "@/tools/GilbertObfuscator/api";
import {
  filterSavedImages,
  type GilbertImage,
  savedImageTime,
} from "@/tools/GilbertObfuscator/composables/savedImageRecords";

const props = defineProps<{
  images: GilbertImage[];
  loading: boolean;
  error?: string;
}>();

const emit = defineEmits<{
  preview: [img: GilbertImage];
  remove: [img: GilbertImage];
  refresh: [];
  open: [file: File];
}>();

const query = ref("");
const failed = ref(new Set<string>());
const actionError = ref("");
const busy = ref<{ id: string; action: "open" | "download" } | null>(null);
let controller: AbortController | undefined;
const uniqueImages = computed(() => [
  ...new Map(props.images.map((image) => [image.id, image])).values(),
]);
const results = computed(() => filterSavedImages(uniqueImages.value, query.value));
const emptyState = computed(() => {
  if (results.value.length) return null;
  if (props.loading) return { icon: Loader2, label: "正在读取图库" };
  if (props.error) return { icon: CloudOff, label: "图库暂时不可用" };
  if (uniqueImages.value.length) return { icon: SearchX, label: "没有匹配的图片" };
  return { icon: Images, label: "还没有保存的图片" };
});

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function dragImage(event: DragEvent, image: GilbertImage) {
  const transfer = event.dataTransfer;
  if (!transfer) return;
  const { cos_url, filename } = image;
  transfer.setData(REFERENCE_DRAG_MIME, JSON.stringify({ cos_url, filename }));
  transfer.setData("text/plain", filename);
  transfer.effectAllowed = "copy";
}

function refresh() {
  failed.value.clear();
  actionError.value = "";
  emit("refresh");
}

function download(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

async function retrieve(image: GilbertImage, action: "open" | "download") {
  if (busy.value) return;
  const request = new AbortController();
  controller = request;
  const timeout = setTimeout(() => {
    if (request.signal.aborted) return;
    actionError.value = "图片读取超时，请重试";
    request.abort();
  }, 60000);
  busy.value = { id: image.id, action };
  actionError.value = "";
  try {
    const file = await fetchSavedPng(image, request.signal);
    if (request.signal.aborted || !props.images.some((item) => item.id === image.id)) return;
    if (action === "open") emit("open", file);
    else download(file);
  } catch (err) {
    if (!request.signal.aborted)
      actionError.value = err instanceof Error ? err.message : "图片读取失败，请稍后重试";
  } finally {
    clearTimeout(timeout);
    busy.value = null;
    controller = undefined;
  }
}

onScopeDispose(() => controller?.abort());
watch(
  sessionVersion,
  () => {
    controller?.abort();
    query.value = "";
    failed.value.clear();
    actionError.value = "";
  },
  { flush: "sync" },
);
</script>

<template>
  <section class="flex min-h-[34rem] min-w-0 flex-col gap-4" aria-label="已保存的图片">
    <header class="flex flex-wrap items-center gap-3">
      <div class="mr-auto flex items-center gap-2">
        <h2 class="text-[17px] font-semibold">已保存的图片</h2>
        <span
          v-if="uniqueImages.length"
          class="text-xs tabular-nums text-(--g-muted)"
          role="status"
        >
          {{ query.trim() ? `${results.length} / ` : "" }}{{ uniqueImages.length }} 张
        </span>
      </div>
      <div class="flex min-w-[min(17rem,100%)] max-w-[24rem] flex-[1_1_17rem] items-center gap-2">
        <label
          class="g-field flex min-w-0 flex-1 items-center gap-2 focus-within:outline-2 focus-within:outline-(--g-accent)"
        >
          <Search class="size-4 shrink-0 text-(--g-muted)" />
          <input
            v-model="query"
            type="search"
            class="min-w-0 flex-1 bg-transparent outline-none"
            placeholder="搜索文件名、尺寸或日期"
            aria-label="搜索文件名、尺寸或日期"
          >
        </label>
        <button
          class="g-btn g-icon shrink-0"
          type="button"
          title="刷新图库"
          aria-label="刷新图库"
          :disabled="loading"
          @click="refresh"
        >
          <RefreshCw :class="{ 'motion-safe:animate-spin': loading }" />
        </button>
      </div>
    </header>

    <p v-if="actionError || (error && !emptyState)" class="text-[13px] text-(--g-bad)" role="alert">
      {{ actionError || error }}
    </p>
    <div
      v-if="emptyState"
      class="g-panel flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center"
      role="status"
    >
      <div class="grid size-12 place-items-center rounded-md bg-(--g-tint) text-(--g-accent)">
        <component
          :is="emptyState.icon"
          class="size-7"
          :class="{ 'motion-safe:animate-spin': loading }"
        />
      </div>
      <h3 class="text-[17px] font-medium">{{ emptyState.label }}</h3>
      <template v-if="!loading">
        <template v-if="error">
          <p class="max-w-[30rem] text-[13px] text-(--g-muted)">{{ error }}</p>
          <button type="button" class="g-btn" @click="refresh"><RefreshCw />重新加载</button>
        </template>
        <button v-else-if="uniqueImages.length" type="button" class="g-btn" @click="query = ''">
          清空搜索
        </button>
        <p v-else class="text-[13px] text-(--g-muted)">在编辑区保存到云端后，图片会显示在这里。</p>
      </template>
    </div>
    <ul v-else class="flex flex-wrap items-stretch gap-3">
      <li
        v-for="image in results"
        :key="image.id"
        class="g-panel min-w-[min(14rem,100%)]! max-w-[19rem] flex-[1_1_14rem] overflow-hidden"
      >
        <button
          type="button"
          class="g-stage group relative flex aspect-[16/10] w-full cursor-zoom-in items-center justify-center overflow-hidden border-b border-(--g-line) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--g-accent)"
          :aria-label="`预览 ${image.filename}`"
          @click="emit('preview', image)"
        >
          <span
            v-if="failed.has(image.cos_url)"
            class="flex items-center gap-2 text-[13px] text-(--g-muted)"
            ><ImageOff class="size-4" />缩略图加载失败</span
          >
          <img
            v-else
            :src="image.cos_url"
            :alt="image.filename"
            loading="lazy"
            decoding="async"
            draggable="true"
            referrerpolicy="no-referrer"
            class="h-full w-full object-contain"
            @dragstart="dragImage($event, image)"
            @error="failed.add(image.cos_url)"
          >
          <span
            class="absolute right-2 bottom-2 rounded-md bg-(--g-surface) p-1.5 text-(--g-ink) opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          >
            <Expand class="size-4" />
          </span>
        </button>
        <div class="space-y-1.5 p-2.5">
          <p class="truncate font-mono text-[13px] font-medium" :title="image.filename">
            {{ image.filename }}
          </p>
          <div
            class="flex flex-wrap items-center justify-between gap-x-2 text-xs tabular-nums text-(--g-muted)"
          >
            <span>{{ image.width }} × {{ image.height }}</span>
            <span>{{ formatBytes(image.size_bytes) }}</span>
          </div>
          <time class="block text-xs tabular-nums text-(--g-muted)" :datetime="image.created_at">{{
            savedImageTime(image.created_at)
          }}</time>
          <div class="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              class="g-btn flex-[1_0_6.25rem]"
              :disabled="!!busy"
              @click="retrieve(image, 'open')"
            >
              <Loader2
                v-if="busy?.id === image.id && busy.action === 'open'"
                class="motion-safe:animate-spin"
              />
              <PencilLine v-else />打开编辑
            </button>
            <button
              type="button"
              class="g-btn g-icon"
              :aria-label="`下载 ${image.filename}`"
              title="下载 PNG"
              :disabled="!!busy"
              @click="retrieve(image, 'download')"
            >
              <Loader2
                v-if="busy?.id === image.id && busy.action === 'download'"
                class="motion-safe:animate-spin"
              />
              <Download v-else />
            </button>
            <button
              type="button"
              class="g-btn g-icon"
              :aria-label="`删除记录 ${image.filename}`"
              title="删除记录"
              :disabled="busy?.id === image.id"
              @click="emit('remove', image)"
            >
              <Trash2 class="text-(--g-bad)" />
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>
