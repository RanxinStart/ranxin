<script setup lang="ts">
import { ref } from "vue";
import { exportFolder, importFolder, message } from "@/api";
import SkillTagPicker from "@/components/SkillTagPicker.vue";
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
const editingDescription = ref(false);
const description = ref("");
const selected = defineModel<string>({ required: true });
const transferring = ref(false);
const status = ref("");
const fallbackTags = ref<string[]>([]);
const failed = ref(false);

function select(id: string) {
  status.value = "";
  editingDescription.value = false;
  emit("select", id);
}

async function transfer(file?: File) {
  const folder = props.folders.find((candidate) => candidate.id === selected.value);
  if (!folder) return;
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
        status.value += ` ${failures.map((item) => `${item.name}: ${item.error}`).join("；")}`;
      }
      emit("imported");
    } else {
      const blob = await exportFolder(folder.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${folder.name}-skills.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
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
  <section
    class="grid gap-4 rounded-3xl border-2 border-line bg-cream p-4 shadow-[0_4px_0_var(--color-line)]"
    aria-label="技能文件夹"
  >
    <nav class="flex flex-wrap gap-2" aria-label="切换文件夹">
      <button
        v-for="folder in folders"
        :key="folder.id"
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-2 text-sm"
        :class="{ 'bg-leaf text-moss': selected === folder.id }"
        :aria-pressed="selected === folder.id"
        :disabled="busy || transferring"
        @click="select(folder.id)"
      >
        {{ folder.name }}
      </button>
    </nav>
    <p v-if="selected" class="text-sm text-copy">
      {{ folders.find((folder) => folder.id === selected)?.description }}
    </p>
    <form
      v-if="editingDescription"
      class="grid gap-2 text-sm"
      @submit.prevent="
        emit('describe', selected, description.trim());
        editingDescription = false;
      "
    >
      <label class="grid gap-1">
        文件夹描述
        <input
          v-model.trim="description"
          required
          maxlength="240"
          class="rounded-lg border border-line px-3 py-2"
        >
      </label>
      <div class="flex gap-3">
        <button type="submit" :disabled="busy || !description.trim()">保存描述</button>
        <button type="button" @click="editingDescription = false">取消</button>
      </div>
    </form>
    <div v-if="selected" class="flex flex-wrap gap-3 text-sm">
      <button
        v-if="canImport && !editingDescription"
        type="button"
        class="rounded-full border border-line px-3 py-2"
        :disabled="busy"
        @click="
          description = folders.find((folder) => folder.id === selected)?.description ?? '';
          editingDescription = true;
        "
      >
        编辑描述
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-2"
        :disabled="busy || transferring"
        @click="transfer()"
      >
        导出当前文件夹
      </button>
      <label
        v-if="canImport"
        class="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-3 py-2 focus-within:outline-2 focus-within:outline-moss"
      >
        导入文件夹
        <input
          class="sr-only"
          type="file"
          accept=".zip"
          :disabled="busy || transferring"
          @change="chooseArchive"
        >
      </label>
    </div>
    <details v-if="selected && canImport" class="text-sm text-copy">
      <summary class="cursor-pointer">旧技能补用标签（可选）</summary>
      <SkillTagPicker
        v-model="fallbackTags"
        :options="tagOptions"
        legend="用于导入包中尚未设置标签的技能"
      />
    </details>
    <p v-if="transferring" role="status" class="text-sm text-copy">正在传输文件夹…</p>
    <p
      v-if="status"
      :role="failed ? 'alert' : 'status'"
      class="text-sm"
      :class="failed ? 'text-warn' : 'text-moss'"
    >
      {{ status }}
    </p>
  </section>
</template>
