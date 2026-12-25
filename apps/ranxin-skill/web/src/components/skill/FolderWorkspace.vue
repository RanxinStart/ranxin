<script setup lang="ts">
import { ChevronDown, Download, FolderCog, Pencil, Upload } from "@lucide/vue";
import { computed, ref } from "vue";
import { exportFolder, importFolder, message } from "@/api";
import SkillTagPicker from "@/components/skill/SkillTagPicker.vue";
import type { FolderDto, TagDto } from "@/types/skill";

const props = defineProps<{
  folders: FolderDto[];
  tagOptions: TagDto[];
  canImport: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  select: [id: string];
  imported: [];
  describe: [id: string, description: string];
}>();
const selected = defineModel<string>({ required: true });
const editingDescription = ref(false);
const description = ref("");
const transferring = ref(false);
const status = ref("");
const fallbackTags = ref<string[]>([]);
const failed = ref(false);
const showOptions = ref(false);

const current = computed(() => props.folders.find((folder) => folder.id === selected.value));

function beginEdit() {
  description.value = current.value?.description ?? "";
  editingDescription.value = true;
}

function saveDescription() {
  if (!selected.value || !description.value.trim()) return;
  emit("describe", selected.value, description.value.trim());
  editingDescription.value = false;
}

async function transfer(file?: File) {
  const folder = current.value;
  if (!folder || transferring.value) return;
  transferring.value = true;
  failed.value = false;
  status.value = "";
  try {
    if (file) {
      const items = await importFolder(folder.id, file, fallbackTags.value);
      const failures = items.filter((item) => item.error);
      const published = items.filter((item) => item.published).length;
      const drafts = items.length - failures.length - published;
      status.value = `已导入 ${drafts} 个草稿，自动发布 ${published} 个版本。`;
      if (failures.length) {
        failed.value = true;
        status.value += ` 失败项：${failures.map((item) => `${item.name}（${item.error}）`).join("；")}`;
      }
      emit("imported");
    } else {
      const blob = await exportFolder(folder.id);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = `${folder.name}-skills.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.value = `已导出「${folder.name}」默认版本 ZIP。`;
    }
  } catch (reason) {
    failed.value = true;
    status.value = message(reason);
  } finally {
    transferring.value = false;
  }
}

function chooseArchive(event: Event) {
  if (!(event.target instanceof HTMLInputElement)) return;
  const file = event.target.files?.[0];
  if (file) void transfer(file);
  event.target.value = "";
}
</script>

<template>
  <section class="surface-panel px-3.5 py-2 sm:px-4" aria-label="当前空间信息与导入导出">
    <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-1 items-center gap-2.5">
        <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-soft text-accent">
          <FolderCog :size="16" />
        </span>
        <h2 class="shrink-0 text-xs font-semibold sm:text-sm">{{ current?.name ?? "技能空间" }}</h2>
        <span
          class="hidden rounded bg-soft px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline"
          >WORKSPACE</span
        >
        <p
          class="min-w-0 flex-1 truncate text-xs text-muted"
          :title="current?.description || undefined"
        >
          {{ current?.description || "该空间暂未填写收录范围说明。" }}
        </p>
      </div>

      <div class="ml-auto flex flex-wrap items-center gap-1.5 text-xs">
        <button
          v-if="canImport && !editingDescription"
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] text-muted transition-colors duration-150 hover:bg-soft hover:text-ink"
          :disabled="busy || transferring"
          @click="beginEdit"
        >
          <Pencil :size="12" />
          编辑说明
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-ink transition-colors duration-150 hover:border-accent/35 hover:text-accent"
          :disabled="busy || transferring || !current"
          @click="transfer()"
        >
          <Download :size="12" />
          导出 ZIP
        </button>
        <label
          v-if="canImport"
          class="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-accent/25 bg-accent-soft px-2 py-1 text-[11px] font-medium text-accent transition-colors duration-150 hover:border-accent/50 focus-within:outline-2 focus-within:outline-accent"
          :class="{ 'pointer-events-none opacity-55': busy || transferring }"
        >
          <Upload :size="12" />
          {{ transferring ? "传输中…" : "导入 ZIP" }}
          <input
            class="sr-only"
            type="file"
            accept=".zip"
            :disabled="busy || transferring"
            @change="chooseArchive"
          >
        </label>
        <button
          v-if="canImport"
          type="button"
          class="grid size-6 place-items-center rounded-md text-muted hover:bg-soft hover:text-ink"
          :aria-expanded="showOptions"
          aria-label="导入补用标签选项"
          title="导入旧包时补用标签"
          @click="showOptions = !showOptions"
        >
          <ChevronDown
            :size="14"
            class="transition-transform"
            :class="{ 'rotate-180': showOptions }"
          />
        </button>
      </div>
    </div>

    <form
      v-if="editingDescription"
      class="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3"
      @submit.prevent="saveDescription"
    >
      <label class="min-w-56 flex-1 text-xs text-muted">
        文件夹收录说明
        <input
          v-model.trim="description"
          required
          maxlength="240"
          class="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
        >
      </label>
      <button
        type="submit"
        class="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-ink"
        :disabled="busy || !description.trim()"
      >
        保存说明
      </button>
      <button
        type="button"
        class="rounded-lg border border-line px-3 py-2 text-xs text-muted hover:bg-soft"
        @click="editingDescription = false"
      >
        取消
      </button>
    </form>

    <div v-if="showOptions && canImport" class="mt-3 rounded-lg border border-line bg-canvas p-3">
      <p class="mb-2 text-xs text-muted">
        旧技能补用标签（可选）：仅用于导入包中尚未设置标签的技能
      </p>
      <SkillTagPicker v-model="fallbackTags" :options="tagOptions" legend="导入补用标签" compact />
    </div>

    <p
      v-if="status"
      :role="failed ? 'alert' : 'status'"
      class="mt-2.5 rounded-lg px-3 py-2 text-xs"
      :class="failed ? 'bg-bad-soft text-bad' : 'bg-good-soft text-good'"
    >
      {{ status }}
    </p>
  </section>
</template>
