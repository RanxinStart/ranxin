<script setup lang="ts">
import { Upload } from "@lucide/vue";
import { ref } from "vue";

import SkillTagPicker from "@/components/SkillTagPicker.vue";
import type { DestinationDto, FolderDto, TagDto } from "@/types/skill";

defineProps<{ busy: boolean; options: TagDto[]; folders: FolderDto[] }>();
const tags = ref<string[]>([]);
const folder = ref("");
const project = ref("");
const projectDescription = ref("");
const emit = defineEmits<{
  submit: [version: string, file: File | FormData, tags: string[], destination: DestinationDto];
}>();
const version = ref("1.0.0");
const files = ref<File[]>([]);
const mode = ref<"zip" | "folder">("zip");
const error = ref("");

function select(event: Event) {
  const input = event.target;
  files.value = input instanceof HTMLInputElement ? Array.from(input.files ?? []) : [];
  error.value = "";
}
function submit() {
  const first = files.value[0];
  if (
    !first ||
    !tags.value.length ||
    !folder.value ||
    (folder.value === "new" && (!project.value.trim() || !projectDescription.value.trim()))
  )
    return;
  const destination =
    folder.value === "new"
      ? { create_folder: project.value.trim(), folder_description: projectDescription.value.trim() }
      : { folder_id: folder.value };
  if (mode.value === "zip") {
    emit("submit", version.value, first, tags.value, destination);
    return;
  }
  const form = new FormData();
  if (
    !files.value.some(
      (file) => file.webkitRelativePath.split("/").length === 2 && file.name === "SKILL.md",
    )
  ) {
    error.value = "请选择根目录中包含 SKILL.md 的文件夹。";
    return;
  }
  for (const file of files.value) {
    const path = file.webkitRelativePath.split("/").slice(1).join("/");
    form.append(path, file);
  }
  emit("submit", version.value, form, tags.value, destination);
}
</script>

<template>
  <form
    class="grid gap-4 rounded-3xl border-2 border-line bg-cream p-5 shadow-[0_4px_0_var(--color-line)]"
    @submit.prevent="submit"
  >
    <h2 class="text-lg font-semibold">上传新草稿</h2>
    <div class="flex flex-wrap gap-4 text-sm">
      <label class="inline-flex items-center gap-2"
        ><input v-model="mode" type="radio" value="zip" @change="files = []">
        ZIP</label
      >
      <label class="inline-flex items-center gap-2"
        ><input v-model="mode" type="radio" value="folder" @change="files = []">
        技能目录</label
      >
    </div>
    <label class="grid gap-1.5 text-sm">
      选择文件
      <input
        v-if="mode === 'zip'"
        type="file"
        accept=".zip,.skill"
        class="min-w-0 rounded-lg border border-line p-2"
        required
        @change="select"
      >
      <input
        v-else
        type="file"
        webkitdirectory
        multiple
        class="min-w-0 rounded-lg border border-line p-2"
        required
        @change="select"
      >
    </label>
    <label class="grid gap-1.5 text-sm">
      版本号
      <input
        v-model.trim="version"
        class="min-w-0 rounded-lg border border-line px-3 py-2"
        pattern="[0-9]+\.[0-9]+\.[0-9]+"
        required
      >
    </label>
    <label class="grid gap-1.5 text-sm"
      >归属文件夹
      <select v-model="folder" required class="rounded-lg border border-line px-3 py-2">
        <option disabled value="">请选择共享或项目文件夹</option>
        <option v-for="item in folders" :key="item.id" :value="item.id">{{ item.name }}</option>
        <option value="new">创建项目文件夹</option>
      </select>
    </label>
    <label v-if="folder === 'new'" class="grid gap-1.5 text-sm"
      >项目名
      <input
        v-model.trim="project"
        maxlength="80"
        required
        class="rounded-lg border border-line px-3 py-2"
      >
    </label>
    <label v-if="folder === 'new'" class="grid gap-1.5 text-sm">
      文件夹描述
      <input
        v-model.trim="projectDescription"
        maxlength="240"
        required
        class="rounded-lg border border-line px-3 py-2"
        placeholder="说明收录哪些技能"
      >
    </label>
    <SkillTagPicker v-model="tags" :options="options" legend="标签（至少选择一项）" />
    <p v-if="error" class="text-sm text-warn" role="alert">{{ error }}</p>
    <p class="text-sm leading-5 text-copy">根目录需包含 SKILL.md。上传后生成 .skill 草稿包。</p>
    <button
      type="submit"
      class="inline-flex items-center justify-center gap-2 rounded-lg bg-moss px-4 py-2 text-sm font-semibold text-white"
      :disabled="
        busy || !files.length || !tags.length || !folder || (folder === 'new' && !project.trim())
      "
    >
      <Upload :size="16" />
      生成草稿
    </button>
  </form>
</template>
