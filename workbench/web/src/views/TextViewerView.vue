<script setup lang="ts">
import { Copy, FileCode2, FolderOpen, RefreshCw } from "@lucide/vue";
import { useClipboard } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { errorMessage, fetchArtifactSource, revealArtifact } from "@/api";
import ArtifactSource from "@/components/artifact/ArtifactSource.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import { textArtifact, textViewerSource } from "@/lib/textViewer";

const item = textArtifact;
const target = computed(() => item.value && textViewerSource(item.value));
const filename = computed(() => item.value?.path.split("/").at(-1) ?? "文本查看器");
const source = ref<string | null>(null);
const loading = ref(false);
const error = ref("");
const feedback = ref("");
const attempt = ref(0);
const { copy, copied, isSupported } = useClipboard();
const lineCount = computed(() => source.value?.split(/\r\n|\r|\n/).length ?? 0);

watch(
  [item, attempt],
  async (_, __, cleanup) => {
    source.value = null;
    error.value = "";
    feedback.value = "";
    loading.value = false;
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
    await copy(source.value);
  } catch {
    feedback.value = "复制失败，可手动选中源码复制。";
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
    <template v-if="item" #toolbar>
      <FileCode2 :size="17" class="shrink-0 text-accent" aria-hidden="true" />
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-[13px] font-semibold" :title="filename">{{ filename }}</h2>
        <p class="truncate font-mono text-[10px] text-ink-soft" :title="item.path">
          {{ target?.project }}/{{ item.path }}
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
        v-if="!item"
        class="grid flex-1 place-content-center gap-2 text-center text-sm text-ink-soft"
      >
        <FileCode2 :size="36" class="mx-auto opacity-60" aria-hidden="true" />
        <p>从创作空间选择一个文本或代码文件。</p>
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
        v-else-if="source !== null && target"
        :key="target.url"
        :source="source"
        :language="target.format.language"
      />
    </div>
    <template v-if="item" #status>
      <span>{{ target?.format.label ?? "文本" }}</span>
      <span v-if="source !== null">{{ lineCount.toLocaleString() }} 行</span>
      <span class="ml-auto">只读</span>
    </template>
  </AppWorkspace>
</template>
