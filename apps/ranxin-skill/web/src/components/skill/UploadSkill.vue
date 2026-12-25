<script setup lang="ts">
import { FileArchive, Folder, Upload } from "@lucide/vue";
import { ref } from "vue";
import SkillTagPicker from "@/components/skill/SkillTagPicker.vue";
import type { DestinationDto, FolderDto, TagDto } from "@/types/skill";

defineProps<{ busy: boolean; options: TagDto[]; folders: FolderDto[] }>();
const tags = ref<string[]>([]);
const folder = ref("");
const project = ref("");
const projectDescription = ref("");
const version = ref("1.0.0");
const files = ref<File[]>([]);
const mode = ref<"zip" | "folder">("zip");
const error = ref("");

const emit = defineEmits<{
  submit: [version: string, file: File | FormData, tags: string[], destination: DestinationDto];
}>();

function setMode(next: "zip" | "folder") {
  mode.value = next;
  files.value = [];
  error.value = "";
}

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
  <form id="upload-skill" class="surface-panel scroll-mt-24 space-y-4 p-5" @submit.prevent="submit">
    <div>
      <h2 class="flex items-center gap-2 text-base font-semibold">
        <Upload :size="17" class="text-accent" />
        上传新草稿
      </h2>
      <p class="mt-1 text-xs leading-5 text-muted">
        上传后先经服务端校验并规范化打包，默认生成草稿。
      </p>
    </div>

    <fieldset class="grid grid-cols-2 gap-1 rounded-lg bg-soft p-1 text-xs">
      <legend class="sr-only">上传方式</legend>
      <button
        type="button"
        class="rounded-md py-1.5 font-medium transition-colors"
        :class="mode === 'zip' ? 'bg-surface text-ink shadow-sm' : 'text-muted'"
        :aria-pressed="mode === 'zip'"
        @click="setMode('zip')"
      >
        ZIP / .skill 包
      </button>
      <button
        type="button"
        class="rounded-md py-1.5 font-medium transition-colors"
        :class="mode === 'folder' ? 'bg-surface text-ink shadow-sm' : 'text-muted'"
        :aria-pressed="mode === 'folder'"
        @click="setMode('folder')"
      >
        技能目录
      </button>
    </fieldset>

    <label
      class="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-4 py-5 text-center transition-colors focus-within:outline-2 focus-within:outline-accent"
      :class="
        files.length
          ? 'border-accent/45 bg-accent-soft/50'
          : 'border-line bg-canvas hover:border-accent/40'
      "
    >
      <FileArchive v-if="mode === 'zip'" :size="24" class="text-accent" />
      <Folder v-else :size="24" class="text-accent" />
      <span class="mt-2 text-xs font-medium text-ink">
        {{
          files.length
            ? mode === "zip"
              ? files[0]?.name
              : `已选 ${files.length} 个文件`
            : mode === "zip"
              ? "点击选择 .zip 或 .skill 文件"
              : "点击选择包含 SKILL.md 的目录"
        }}
      </span>
      <span class="mt-1 text-[11px] text-muted">单包不超过 16 MiB，根目录需含 SKILL.md</span>
      <input
        :key="mode"
        type="file"
        class="sr-only"
        :accept="mode === 'zip' ? '.zip,.skill' : undefined"
        :webkitdirectory="mode === 'folder' ? true : undefined"
        :multiple="mode === 'folder'"
        required
        @change="select"
      >
    </label>

    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
      <label class="block text-xs font-medium text-ink">
        版本号
        <input
          v-model.trim="version"
          class="mt-1.5 w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-sm font-normal text-ink"
          pattern="[0-9]+\.[0-9]+\.[0-9]+"
          placeholder="1.0.0"
          required
        >
      </label>
      <label class="block text-xs font-medium text-ink">
        归属文件夹
        <select
          v-model="folder"
          required
          class="mt-1.5 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-normal text-ink"
        >
          <option disabled value="">请选择共享或项目文件夹</option>
          <option v-for="item in folders" :key="item.id" :value="item.id">{{ item.name }}</option>
          <option value="new">＋ 创建项目文件夹</option>
        </select>
      </label>
    </div>

    <template v-if="folder === 'new'">
      <label class="block text-xs font-medium text-ink">
        新项目名
        <input
          v-model.trim="project"
          maxlength="80"
          required
          class="mt-1.5 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-normal"
        >
      </label>
      <label class="block text-xs font-medium text-ink">
        文件夹收录说明
        <input
          v-model.trim="projectDescription"
          maxlength="240"
          required
          placeholder="说明收录哪些技能"
          class="mt-1.5 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-normal"
        >
      </label>
    </template>

    <div>
      <p class="mb-2 text-xs font-medium text-ink">用途标签（至少一项）</p>
      <SkillTagPicker v-model="tags" :options="options" legend="" compact />
    </div>

    <p v-if="error" class="rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad" role="alert">
      {{ error }}
    </p>

    <button
      type="submit"
      class="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
      :disabled="
        busy ||
        !files.length ||
        !tags.length ||
        !folder ||
        (folder === 'new' && (!project.trim() || !projectDescription.trim()))
      "
    >
      <Upload :size="15" />
      {{ busy ? "正在处理…" : "生成草稿" }}
    </button>
  </form>
</template>
