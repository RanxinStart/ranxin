<script setup lang="ts">
import { Check, Copy, ExternalLink, X } from "@lucide/vue";
import { usePopupAll } from "@stardev/fn-component-gen";
import { useClipboard, useEventListener } from "@vueuse/core";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { errorMessage, fetchArtifactSource } from "@/api";
import ArtifactSource from "@/components/artifact/ArtifactSource.vue";
import type { ArtifactView } from "@/types/workbench";

const props = defineProps<{ artifact: ArtifactView; signal: AbortSignal }>();

const { usePopupVisible, usePopupMethods } = usePopupAll();
const visible = usePopupVisible();
const { close } = usePopupMethods();
const mode = ref<"image" | "source">(props.artifact.kind === "json" ? "source" : "image");
const language = props.artifact.kind === "svg" ? "svg" : "json";
const source = ref<string | null>(null);
const loading = ref(false);
const error = ref("");
const imageError = ref(false);
const copyError = ref(false);
const { copy, copied } = useClipboard();
const request = new AbortController();
const panel = ref<HTMLElement>();

function cancel(): void {
  close("cancel");
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.stopPropagation();
    cancel();
  }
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
  [visible, mode],
  async ([open, value]) => {
    if (!open) return;
    await nextTick();
    panel.value?.focus({ preventScroll: true });
    if (value === "source" && !error.value) void loadSource();
  },
  { immediate: true },
);
const title = computed(() => props.artifact.title);
</script>
<template>
  <Transition name="rx-preview">
    <div
      v-if="visible"
      class="pointer-events-auto absolute inset-0 z-80 flex items-center justify-center bg-black/35 p-4"
    >
      <Transition name="rx-preview-pop" appear>
        <section
          ref="panel"
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          tabindex="-1"
          @keydown="onKeydown"
          class="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl focus:outline-none"
        >
          <header
            class="flex shrink-0 items-start justify-between gap-3 border-b border-line px-5 py-3.5"
          >
            <div class="min-w-0">
              <h2 class="break-words font-semibold">{{ artifact.title }}</h2>
              <p class="mt-0.5 truncate font-mono text-xs text-ink-soft">{{ artifact.path }}</p>
            </div>
            <button type="button" class="shell-control shrink-0" aria-label="关闭" @click="cancel">
              <X :size="16" />
            </button>
          </header>
          <div class="min-h-0 flex-1 overflow-auto px-5 py-4">
            <div class="space-y-3">
              <div
                v-if="artifact.kind !== 'image'"
                class="flex flex-wrap items-center justify-between gap-2"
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
                    v-if="artifact.kind !== 'html' && artifact.fileUrl"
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
                class="flex min-h-40 items-center justify-center overflow-auto rounded-lg bg-paper-deep/55 p-4 sm:min-h-60"
              >
                <p v-if="imageError" class="text-sm text-ink-soft" role="status">
                  图像无法显示{{ artifact.kind === "svg" ? "，可切换到源码。" : "。" }}
                </p>
                <img
                  v-else-if="artifact.previewUrl"
                  :src="artifact.previewUrl"
                  :alt="artifact.title"
                  class="h-auto max-h-[52vh] max-w-full object-contain"
                  @error="imageError = true"
                >
              </div>
              <div
                v-else
                class="flex min-h-40 flex-col overflow-hidden rounded-lg border border-line"
              >
                <p
                  v-if="copyError"
                  class="border-b border-line px-4 py-2 text-xs text-ochre"
                  role="status"
                >
                  复制失败，可手动选择源码。
                </p>
                <div v-if="error" class="flex items-center justify-between gap-3 p-4 text-sm">
                  <p>{{ error }}</p>
                  <button type="button" class="btn-quiet shrink-0" @click="loadSource">重试</button>
                </div>
                <p v-else-if="source === null" class="p-4 text-sm text-ink-soft" role="status">
                  正在读取源码…
                </p>
                <ArtifactSource v-else :source="source" :language="language" />
              </div>
            </div>
          </div>
        </section>
      </Transition>
    </div>
  </Transition>
</template>
<style scoped>
.rx-preview-enter-active {
  transition: opacity 0.18s ease;
}
.rx-preview-leave-active {
  transition: opacity 0.16s ease;
}
.rx-preview-enter-from,
.rx-preview-leave-to {
  opacity: 0;
}
.rx-preview-pop-enter-active {
  transition:
    transform 0.26s cubic-bezier(0.34, 1.36, 0.64, 1),
    opacity 0.2s ease;
}
.rx-preview-pop-leave-active {
  transition:
    transform 0.15s ease,
    opacity 0.15s ease;
}
.rx-preview-pop-enter-from,
.rx-preview-pop-leave-to {
  opacity: 0;
  transform: scale(0.96) translateY(8px);
}
</style>
