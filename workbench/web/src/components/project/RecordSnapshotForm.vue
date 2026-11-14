<script setup lang="ts">
import { Camera, X } from "@lucide/vue";
import { computed, ref } from "vue";
import { createSnapshot, errorIssues, errorMessage } from "@/api";
import type { ProjectDetail, SnapshotDetail } from "@/types/workbench";

const props = defineProps<{ project: ProjectDetail }>();
const emit = defineEmits<{
  recorded: [snapshot: SnapshotDetail];
  cancel: [];
}>();

const title = ref("");
const note = ref("");
const submitting = ref(false);
const error = ref("");
const issues = ref<string[]>([]);

const saved = computed(
  () => props.project.artifacts.filter((artifact) => artifact.storage === "saved").length,
);
const pending = computed(
  () => props.project.artifacts.filter((artifact) => artifact.storage === "pending").length,
);

async function submit(): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  error.value = "";
  issues.value = [];
  try {
    const snapshot = await createSnapshot(props.project.id, {
      title: title.value.trim() || undefined,
      note: note.value.trim() || undefined,
    });
    title.value = "";
    note.value = "";
    emit("recorded", snapshot);
  } catch (caught) {
    error.value = errorMessage(caught);
    issues.value = errorIssues(caught);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <form class="border border-ink/25 bg-white/60" @submit.prevent="submit">
    <div class="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
      <p class="flex items-center gap-2 font-mono text-[10px] tracking-[0.2em] text-ink">
        <Camera :size="13" :stroke-width="1.5" />
        RECORD SNAPSHOT
      </p>
      <button
        type="button"
        class="text-ink-soft transition-colors hover:text-ink"
        aria-label="收起快照表单"
        @click="emit('cancel')"
      >
        <X :size="16" />
      </button>
    </div>
    <div class="space-y-3 px-4 py-4">
      <p class="text-[11px] leading-5 text-ink-soft">
        固定当前任务说明原文与全部资源指纹，只追加到 workflow.json，不复制文件。
        当前 {{ saved }} 件已落盘<template v-if="pending">，{{ pending }} 件待落盘</template>。
      </p>
      <div>
        <label for="snapshot-title" class="mb-1 block font-mono text-[10px] text-ink-soft">
          标题（可选）
        </label>
        <input
          id="snapshot-title"
          v-model="title"
          class="field"
          maxlength="120"
          placeholder="留空则按时间命名"
        >
      </div>
      <div>
        <label for="snapshot-note" class="mb-1 block font-mono text-[10px] text-ink-soft">
          备注（可选）
        </label>
        <textarea
          id="snapshot-note"
          v-model="note"
          class="field resize-y"
          rows="3"
          maxlength="500"
          placeholder="记录这次定稿的背景、取舍或待办"
        />
      </div>
      <div
        v-if="error"
        role="alert"
        class="border border-[#c98a7a]/60 bg-[#f7ece8] px-3 py-2 text-[11px] leading-5 text-[#8d4b3a]"
      >
        <p>{{ error }}</p>
        <ul v-if="issues.length" class="mt-1 list-disc space-y-0.5 pl-4 font-mono text-[10px]">
          <li v-for="issue in issues" :key="issue">{{ issue }}</li>
        </ul>
      </div>
      <div class="flex items-center gap-2">
        <button type="submit" class="btn" :disabled="submitting">
          {{ submitting ? "记录中…" : "记录快照" }}
        </button>
        <button type="button" class="btn-quiet" :disabled="submitting" @click="emit('cancel')">
          取消
        </button>
      </div>
    </div>
  </form>
</template>
