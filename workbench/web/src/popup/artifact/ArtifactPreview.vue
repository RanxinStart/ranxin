<script setup lang="ts">
import { Check, Copy, ExternalLink, X } from "@lucide/vue";
import { usePopupAll } from "@stardev/fn-component-gen";
import { useClipboard, useEventListener } from "@vueuse/core";
import {
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { errorMessage, fetchArtifactSource } from "@/api";
import ArtifactSource from "@/components/artifact/ArtifactSource.vue";
import type { ArtifactView } from "@/types/workbench";

const props = defineProps<{ artifact: ArtifactView; signal: AbortSignal }>();
const popup = usePopupAll();
const settled = ref(false);
const open = computed(() => popup.visible.value && !settled.value);
const mode = ref<"image" | "source">(props.artifact.kind === "json" ? "source" : "image");
const language = props.artifact.kind === "svg" ? "svg" : "json";
const source = ref<string | null>(null);
const loading = ref(false);
const error = ref("");
const imageError = ref(false);
const copyError = ref(false);
const { copy, copied } = useClipboard();
const request = new AbortController();

function cancel(): void {
  if (settled.value) return;
  settled.value = true;
  request.abort();
  if (props.signal.reason !== "back") popup.close("cancel");
}

function handleOpen(value: boolean): void {
  if (!value) cancel();
}

async function loadSource(): Promise<void> {
  if (source.value !== null || loading.value || request.signal.aborted || !props.artifact.fileUrl)
    return;
  loading.value = true;
  error.value = "";
  try {
    source.value = await fetchArtifactSource(props.artifact.fileUrl, request.signal);
  } catch (caught) {
    if (!request.signal.aborted) error.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}

async function copySource(): Promise<void> {
  if (source.value === null) return;
  copyError.value = false;
  try {
    await copy(source.value);
  } catch {
    copyError.value = true;
  }
}

useEventListener(props.signal, "abort", cancel);
onMounted(() => {
  if (props.signal.aborted) cancel();
});
onBeforeUnmount(() => request.abort());
watch(
  mode,
  (value) => {
    if (value === "source" && !error.value) void loadSource();
  },
  { immediate: true },
);
</script>

<template>
  <DialogRoot :open="open" @update:open="handleOpen">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 z-40 bg-[#151d32]/45 backdrop-blur-[2px]" />
      <DialogContent
        class="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[18px] border border-white/70 bg-surface text-ink shadow-[0_20px_70px_#1020443b] sm:inset-x-5 sm:top-1/2 sm:bottom-auto sm:w-auto sm:max-w-4xl sm:-translate-y-1/2 sm:rounded-[18px]"
        @close-auto-focus.prevent
      >
        <div
          class="flex shrink-0 items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5"
        >
          <div class="min-w-0">
            <DialogTitle class="truncate text-base font-semibold" :title="artifact.title">
              {{ artifact.title }}
            </DialogTitle>
            <DialogDescription
              class="truncate font-mono text-[11px] text-ink-soft"
              :title="artifact.path"
            >
              {{ artifact.path }}
            </DialogDescription>
          </div>
          <button
            type="button"
            class="btn-quiet min-h-10 min-w-10 shrink-0 justify-center px-0"
            aria-label="关闭预览"
            @click="cancel"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </div>
        <div
          v-if="artifact.kind !== 'image'"
          class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/60 px-3 py-2 sm:px-5"
        >
          <fieldset v-if="artifact.kind === 'svg'" class="segmented shrink-0">
            <legend class="sr-only">SVG 查看方式</legend>
            <button
              type="button"
              class="segment"
              :aria-pressed="mode === 'image'"
              @click="mode = 'image'"
            >
              图像
            </button>
            <button
              type="button"
              class="segment"
              :aria-pressed="mode === 'source'"
              @click="mode = 'source'"
            >
              源码
            </button>
          </fieldset>
          <span v-else class="font-mono text-xs font-semibold text-accent">JSON</span>
          <div class="flex flex-wrap items-center gap-2">
            <button
              v-if="mode === 'source' && source !== null"
              type="button"
              class="btn-quiet"
              @click="copySource"
            >
              <component :is="copied ? Check : Copy" :size="14" aria-hidden="true" />
              {{ copied ? "已复制" : "复制源码" }}
            </button>
            <a
              v-if="artifact.fileUrl"
              :href="artifact.fileUrl"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-quiet"
            >
              {{ artifact.kind === "json" ? "下载原文件" : "打开原文件" }}
              <ExternalLink :size="14" aria-hidden="true" />
            </a>
          </div>
        </div>
        <div
          v-if="mode === 'image'"
          class="flex min-h-40 items-center justify-center overflow-auto bg-paper-deep/55 p-4 sm:min-h-60 sm:p-6"
        >
          <p v-if="imageError" class="text-sm text-ink-soft" role="status">
            图像无法显示{{ artifact.kind === "svg" ? "，可切换到源码。" : "。" }}
          </p>
          <img
            v-else-if="artifact.previewUrl"
            :src="artifact.previewUrl"
            :alt="artifact.title"
            class="h-auto max-h-[65dvh] max-w-full object-contain"
            @error="imageError = true"
          >
        </div>
        <div v-else class="flex min-h-40 flex-col overflow-hidden sm:min-h-60">
          <p
            v-if="copyError"
            class="border-b border-line px-4 py-2 text-xs text-ochre"
            role="status"
          >
            复制失败，可手动选择源码。
          </p>
          <div
            v-if="error"
            class="flex items-center justify-between gap-3 p-4 text-sm"
            role="status"
          >
            <p>{{ error }}</p>
            <button type="button" class="btn-quiet shrink-0" @click="loadSource">重试</button>
          </div>
          <p v-else-if="source === null" class="p-4 text-sm text-ink-soft" role="status">
            正在读取源码…
          </p>
          <ArtifactSource v-else :source="source" :language="language" />
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
