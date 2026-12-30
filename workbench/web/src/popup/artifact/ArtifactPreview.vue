<script setup lang="ts">
import { Copy, ExternalLink, X } from "@lucide/vue";
import { usePopupAll } from "@stardev/fn-component-gen";
import { useEventListener } from "@vueuse/core";
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { errorMessage, fetchArtifactSource } from "@/api";
import ArtifactSource from "@/components/artifact/ArtifactSource.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { downloadMessage, downloadRegisteredFile } from "@/lib/fileDownload";
import { textViewerSource } from "@/lib/textViewer";
import type { ArtifactView } from "@/types/workbench";

const props = defineProps<{ artifact: ArtifactView; signal: AbortSignal }>();

const { visible, close } = usePopupAll();

const source = ref<string | null>(null);
const loading = ref(false);
const error = ref("");

const copyError = ref(false);
const { copy, copied } = useDesktopClipboard();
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

const saving = ref(false);
const saveFeedback = ref("");
async function saveFile() {
  const target = textViewerSource(props.artifact);
  if (!target || saving.value) return;
  saving.value = true;
  try {
    saveFeedback.value = downloadMessage(
      await downloadRegisteredFile(target.project, props.artifact.id),
    );
  } catch (caught) {
    saveFeedback.value = errorMessage(caught);
  } finally {
    saving.value = false;
  }
}
async function copySource(): Promise<void> {
  if (source.value === null) return;
  copyError.value = false;
  try {
    if (!(await copy(source.value))) throw new Error("复制失败");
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
  visible,
  async (open) => {
    if (!open) return;
    await nextTick();
    panel.value?.focus({ preventScroll: true });
    if (!error.value) void loadSource();
  },
  { immediate: true },
);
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
          :aria-label="artifact.title"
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
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="font-mono text-xs font-semibold text-accent">JSON</span>
                <div class="flex items-center gap-2">
                  <button
                    v-if="source !== null"
                    type="button"
                    class="btn-quiet"
                    @click="copySource"
                  >
                    <Copy :size="14" aria-hidden="true" />
                    {{ copied ? "已复制" : "复制源码" }}
                  </button>
                  <button
                    v-if="textViewerSource(artifact)"
                    type="button"
                    :disabled="saving"
                    class="btn-quiet"
                    @click="saveFile"
                  >
                    下载原文件
                    <ExternalLink :size="14" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div class="flex min-h-40 flex-col overflow-hidden rounded-lg border border-line">
                <p v-if="saveFeedback" role="status" class="px-4 py-2 text-xs">
                  {{ saveFeedback }}
                </p>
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
                <ArtifactSource v-else :source="source" language="json" />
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
