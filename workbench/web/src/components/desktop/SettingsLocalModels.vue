<script setup lang="ts">
import { FolderOpen } from "@lucide/vue";
import { localModelFolderKey } from "@shared/preferences";
import { onMounted, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { usePreference } from "@/lib/desktopPreferences";

const folder = usePreference(localModelFolderKey, "");
const defaultFolder = ref("");
const busy = ref(false);
const error = ref("");
const choosing = ref(false);
const pathDraft = ref("");
const listing = ref<{
  root: string;
  parent: string | null;
  folders: { name: string; path: string }[];
}>();

async function request(root?: string, initial = false) {
  busy.value = true;
  error.value = "";
  try {
    const response = await fetch(
      "/api/local-models/folder",
      root === undefined
        ? undefined
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Ranxin-Action": "browse-local-model-folders",
            },
            body: JSON.stringify({ root, initial }),
          },
    );
    if (
      response.status === 404 ||
      !response.headers.get("content-type")?.includes("application/json")
    ) {
      throw new Error("当前工作台后端版本较旧，请刷新工作台后重试。");
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? "目录设置读取失败");
    if (root !== undefined && typeof data.root === "string" && Array.isArray(data.folders)) {
      listing.value = data;
      pathDraft.value = data.root;
    } else if (root === undefined && typeof data.defaultRoot === "string") {
      defaultFolder.value = data.defaultRoot;
    } else {
      throw new Error("目录接口返回异常，请刷新工作台后重试。");
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "目录设置读取失败";
  } finally {
    busy.value = false;
  }
}

function openPicker() {
  choosing.value = true;
  listing.value = undefined;
  pathDraft.value = folder.value || defaultFolder.value;
  if (pathDraft.value) void request(pathDraft.value, true);
}

function selectFolder() {
  if (!listing.value || pathDraft.value !== listing.value.root) return;
  folder.value = listing.value.root === defaultFolder.value ? "" : listing.value.root;
  choosing.value = false;
}

onMounted(() => void request());
</script>

<template>
  <section class="space-y-4" aria-labelledby="local-model-settings-heading">
    <h2 id="local-model-settings-heading" class="text-lg font-semibold text-ink">本地模型</h2>
    <div class="space-y-3 rounded-xl border border-line bg-paper p-4">
      <div class="flex items-center gap-2 text-sm font-semibold text-ink">
        <FolderOpen :size="17" aria-hidden="true" />
        模型文件夹
      </div>
      <p class="break-all rounded-md bg-surface px-3 py-2 font-mono text-sm text-ink">
        {{ folder || defaultFolder || (error ? "默认目录暂不可用" : "正在读取默认目录…") }}
      </p>
      <p v-if="folder && defaultFolder" class="break-all text-xs text-ink-soft">
        默认目录 {{ defaultFolder }}
      </p>
      <div class="flex flex-wrap gap-2">
        <AppButton size="sm" variant="primary" :disabled="busy || choosing" @click="openPicker"
          >选择目录</AppButton
        >
        <AppButton
          size="sm"
          :disabled="busy || !folder"
          @click="
            folder = '';
            choosing = false;
            error = '';
          "
          >恢复默认</AppButton
        >
      </div>
      <div v-if="choosing" class="space-y-3 rounded-lg border border-line bg-surface p-3">
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="request(pathDraft.trim())">
          <label class="grid min-w-[min(100%,14rem)] flex-1 gap-1 text-xs text-ink-soft">
            文件夹绝对路径
            <input
              v-model="pathDraft"
              :disabled="busy"
              spellcheck="false"
              class="w-full rounded-md border border-line bg-paper px-2.5 py-1.5 font-mono text-sm text-ink"
            >
          </label>
          <AppButton size="sm" type="submit" :disabled="!pathDraft.trim()" :busy="busy"
            >前往</AppButton
          >
        </form>
        <template v-if="listing">
          <AppButton
            size="sm"
            variant="ghost"
            :disabled="busy || !listing.parent"
            @click="listing.parent && request(listing.parent)"
            >上一级</AppButton
          >
          <div class="max-h-52 overflow-auto rounded-md border border-line bg-paper">
            <p v-if="!listing.folders.length" class="p-2.5 text-xs text-ink-soft">
              此处没有子文件夹
            </p>
            <button
              v-for="item in listing.folders"
              :key="item.path"
              type="button"
              :disabled="busy"
              class="flex w-full items-center gap-2 border-b border-line px-2.5 py-2 text-left text-sm last:border-b-0 hover:bg-surface"
              @click="request(item.path)"
            >
              <FolderOpen :size="15" aria-hidden="true" class="shrink-0" /><span
                class="break-all"
                >{{
                  item.name
                }}</span
              >
            </button>
          </div>
        </template>
        <div class="flex flex-wrap gap-2">
          <AppButton
            size="sm"
            variant="primary"
            :disabled="busy || !listing || pathDraft !== listing.root"
            @click="selectFolder"
            >使用此目录</AppButton
          >
          <AppButton
            size="sm"
            variant="ghost"
            :disabled="busy"
            @click="
              choosing = false;
              error = '';
            "
            >取消</AppButton
          >
        </div>
      </div>
      <p class="text-xs text-ink-soft">切换目录后会刷新模型状态。已有文件继续保存在原位置。</p>
      <p v-if="error" role="alert" class="text-sm text-red-600">{{ error }}</p>
    </div>
  </section>
</template>
