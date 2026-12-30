<script setup lang="ts">
import { Copy, Download, FileCode2, FolderOpen, RefreshCw } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { errorMessage, fetchArtifactSource, revealArtifact } from "@/api";
import ArtifactSource from "@/components/artifact/ArtifactSource.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { useDesktopClipboard } from "@/composables/useDesktopClipboard";
import { downloadFile, downloadMessage, downloadRegisteredFile } from "@/lib/fileDownload";
import { modelTextPreview, textArtifact, textViewerSource } from "@/lib/textViewer";

const item = textArtifact;
const target = computed(() => item.value && textViewerSource(item.value));
const filename = computed(
  () => modelTextPreview.value?.filename ?? item.value?.path.split("/").at(-1) ?? "文本查看器",
);
const format = computed(() => modelTextPreview.value?.format ?? target.value?.format);
const source = ref<string | null>(null);
const loading = ref(false);
const error = ref("");
const feedback = ref("");
const attempt = ref(0);
const { copy, copied, isSupported } = useDesktopClipboard();
const lineCount = computed(() => source.value?.split(/\r\n|\r|\n/).length ?? 0);

watch(
  [item, modelTextPreview, attempt],
  async (_, __, cleanup) => {
    source.value = null;
    error.value = "";
    feedback.value = "";
    loading.value = false;
    if (modelTextPreview.value) {
      source.value = modelTextPreview.value.text;
      return;
    }
    if (!target.value) return;
    const request = new AbortController();
    cleanup(() => request.abort());
    loading.value = true;
    try {
      const text = await fetchArtifactSource(target.value.url, request.signal);
      if (!request.signal.aborted) {
        if (text.includes("\0")) throw new Error("此文件不是可读取的文本。");
        source.value = text;
      }
    } catch (caught) {
      if (!request.signal.aborted) error.value = errorMessage(caught);
    } finally {
      if (!request.signal.aborted) loading.value = false;
    }
  },
  { immediate: true },
);

async function copySource() {
  if (source.value === null) return;
  try {
    if (!(await copy(source.value))) throw new Error("复制失败");
  } catch {
    feedback.value = "复制失败，可手动选中源码复制。";
  }
}

const saving = ref(false);
const canDownload = computed(
  () => !!modelTextPreview.value || (!!target.value && /\.json$/i.test(filename.value)),
);
async function saveFile() {
  const file = item.value;
  const model = modelTextPreview.value;
  const project = target.value?.project;
  if (saving.value || !canDownload.value || !(model || (file && project))) return;
  saving.value = true;
  try {
    const pending = model
      ? downloadFile(model.filename, new Blob([model.text]))
      : file && project
        ? downloadRegisteredFile(project, file.id)
        : undefined;
    if (!pending) return;
    const saved = await pending;
    if (item.value === file && modelTextPreview.value === model)
      feedback.value = downloadMessage(saved);
  } catch (caught) {
    if (item.value === file && modelTextPreview.value === model)
      feedback.value = errorMessage(caught);
  } finally {
    saving.value = false;
  }
}

async function reveal() {
  if (!item.value || !target.value) return;
  const file = item.value;
  try {
    await revealArtifact(target.value.project, file.id);
  } catch (caught) {
    if (item.value === file) feedback.value = errorMessage(caught);
  }
}
</script>

<template>
  <AppWorkspace label="文本查看器" :scroll="false" data-text-viewer>
    <template v-if="item || modelTextPreview" #toolbar>
      <FileCode2 :size="17" class="shrink-0 text-accent" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-[13px] font-semibold" :title="filename">{{ filename }}</h2>
        <p class="truncate font-mono text-[10px] text-ink-soft" :title="item?.path">
          {{ item ? `${target?.project}/${item.path}` : "本次模型输出 · 未保存为文件" }}
        </p>
      </div>
      <AppButton
        v-if="source !== null && isSupported"
        size="sm"
        variant="ghost"
        :icon-label="copied ? '已复制源码' : '复制源码'"
        @click="copySource"
      >
        <Copy :size="15" aria-hidden="true" />
      </AppButton>
      <AppButton
        v-if="canDownload"
        size="sm"
        variant="ghost"
        icon-label="保存到下载目录"
        :busy="saving"
        @click="saveFile"
        ><Download :size="15" aria-hidden="true" /></AppButton
      >
      <AppButton v-if="target" size="sm" variant="ghost" icon-label="打开文件位置" @click="reveal">
        <FolderOpen :size="15" aria-hidden="true" />
      </AppButton>
      <AppButton
        v-if="target"
        size="sm"
        variant="ghost"
        icon-label="重新读取"
        :busy="loading"
        @click="attempt++"
      >
        <RefreshCw :size="15" aria-hidden="true" />
      </AppButton>
    </template>
    <div class="flex h-full min-h-0 min-w-0 flex-col">
      <p v-if="feedback" role="status" class="border-b border-line px-3 py-2 text-xs text-ochre">
        {{ feedback }}
      </p>
      <div
        v-if="!item && !modelTextPreview"
        class="grid flex-1 place-content-center gap-2 text-center text-sm text-ink-soft"
      >
        <FileCode2 :size="36" class="mx-auto opacity-60" aria-hidden="true" />
        <p>在创作空间或本地模型中选择要查看的文本。</p>
      </div>
      <div
        v-else-if="error"
        class="grid flex-1 place-content-center gap-3 p-5 text-center text-sm text-ink-soft"
      >
        <p role="alert">{{ error }}</p>
        <AppButton size="sm" class="mx-auto" @click="attempt++">重试</AppButton>
      </div>
      <p
        v-else-if="loading"
        role="status"
        class="grid flex-1 place-content-center text-sm text-ink-soft"
      >
        正在读取文本…
      </p>
      <ArtifactSource
        v-else-if="source !== null && format"
        :key="target?.url ?? filename"
        :source="source"
        :language="format.language"
      />
    </div>
    <template v-if="item || modelTextPreview" #status>
      <span>{{ format?.label ?? "文本" }}</span>
      <span v-if="source !== null">{{ lineCount.toLocaleString() }} 行</span>
      <span class="ml-auto">只读</span>
    </template>
  </AppWorkspace>
</template>
