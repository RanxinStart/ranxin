<script setup lang="ts">
import { Pencil, Plus, Tag, Trash2, X } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import type { PromptTag } from "./types";

const visible = usePopupVisible();
const { confirm } = usePopupMethods();

const tags = ref<PromptTag[]>([]);
const loading = ref(true);
const editingId = ref<string | null>(null);
const showForm = ref(false);
const nameDraft = ref("");
const saving = ref(false);
const changed = ref(false);

onMounted(async () => {
  await loadTags();
});

async function loadTags() {
  loading.value = true;
  try {
    tags.value = ((await apiClient.get("/prompt-tags")) as PromptTag[]) || [];
  } catch (e) {
    console.error("Failed to load tags", e);
  } finally {
    loading.value = false;
  }
}

function startCreate() {
  editingId.value = null;
  nameDraft.value = "";
  showForm.value = true;
}

function startEdit(tag: PromptTag) {
  editingId.value = tag.id;
  nameDraft.value = tag.name;
  showForm.value = true;
}

function cancelEdit() {
  editingId.value = null;
  nameDraft.value = "";
  showForm.value = false;
}

async function saveTag() {
  const name = nameDraft.value.trim();
  if (!name || saving.value) return;
  saving.value = true;
  try {
    if (editingId.value) {
      await apiClient.put(`/prompt-tags/${editingId.value}`, { name });
    } else {
      await apiClient.post("/prompt-tags", { name });
    }
    changed.value = true;
    cancelEdit();
    await loadTags();
  } catch (e) {
    console.error("Failed to save tag", e);
    alert((e as Error).message || "保存失败，请重试");
  } finally {
    saving.value = false;
  }
}

async function deleteTag(tag: PromptTag) {
  const ok = await useConfirm({
    title: "删除标签",
    message: `确定删除标签「${tag.name}」吗？已贴过该标签的图片会移除这个标签。`,
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-tags/${tag.id}`);
    changed.value = true;
    if (editingId.value === tag.id) cancelEdit();
    await loadTags();
  } catch (e) {
    console.error("Failed to delete tag", e);
  }
}

function handleClose() {
  confirm({ changed: changed.value });
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 bg-ink/30 backdrop-blur-md flex items-center justify-center p-8 animate-fade-in"
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-xl max-h-[75vh] bg-[rgba(253,250,244,0.95)] rounded-[3px] shadow-dialog border border-gold-line flex flex-col overflow-hidden"
    >
      <div class="flex items-center justify-between px-6 py-4 border-b border-gold-line shrink-0">
        <div>
          <h5 class="font-serif font-bold text-ink">标签管理</h5>
          <p class="text-[11px] text-ink-mute mt-0.5">标签独立维护，可贴到任意输出图片</p>
        </div>
        <button
          type="button"
          @click="handleClose"
          class="text-ink-mute hover:text-ink transition-colors"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="flex-1 overflow-y-auto custom-scrollbar p-6">
        <!-- 新增 / 编辑表单 -->
        <div v-if="showForm" class="mb-4 p-4 bg-sky/10 border border-gold-line rounded-[3px]">
          <div class="flex items-center justify-between mb-3">
            <span class="text-sm font-bold text-ink">
              {{ editingId ? "编辑标签" : "新增标签" }}
            </span>
            <button type="button" @click="cancelEdit" class="text-ink-mute hover:text-ink">
              <X class="w-4 h-4" />
            </button>
          </div>
          <div class="flex items-center gap-2">
            <input
              v-model="nameDraft"
              type="text"
              maxlength="50"
              placeholder="标签名，例如：高光 / 废片 / 待复用"
              class="flex-1 px-3 py-2 bg-white/70 border border-gold-line rounded-[2px] text-sm text-ink focus:border-gold/50 focus:outline-none"
              @keydown.enter.prevent="saveTag"
            >
            <button
              type="button"
              @click="saveTag"
              :disabled="!nameDraft.trim() || saving"
              class="px-4 py-2 text-sm font-semibold bg-gold text-white rounded-[2px] hover:bg-gold/85 transition-colors disabled:opacity-50"
            >
              {{ editingId ? "保存" : "添加" }}
            </button>
          </div>
        </div>

        <div v-if="loading" class="py-10 flex justify-center">
          <div class="animate-spin rounded-full h-8 w-8 border-2 border-gold-line border-t-gold" />
        </div>

        <div
          v-else-if="tags.length === 0"
          class="h-40 flex flex-col items-center justify-center text-ink-mute"
        >
          <Tag class="w-10 h-10 mb-2 opacity-30" />
          <p class="text-sm">还没有标签</p>
        </div>

        <div v-else class="space-y-2">
          <article
            v-for="tag in tags"
            :key="tag.id"
            class="flex items-center gap-3 p-3 rounded-[3px] border border-gold-line bg-white/60"
          >
            <span class="px-2 py-0.5 text-xs font-semibold bg-gold/15 text-gold rounded-[2px]">{{
              tag.name
            }}</span>
            <span class="text-[10px] text-ink-mute font-mono">
              {{ tag.image_count || 0 }}
              张图
            </span>
            <div class="ml-auto flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                @click="startEdit(tag)"
                class="p-1.5 hover:bg-ink/[0.06] rounded-[2px] text-ink-mute hover:text-sky transition-colors"
                title="编辑"
              >
                <Pencil class="w-4 h-4" />
              </button>
              <button
                type="button"
                @click="deleteTag(tag)"
                class="p-1.5 hover:bg-rose-500/10 hover:text-rose-700 rounded-[2px] text-ink-mute transition-colors"
                title="删除"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </article>
        </div>
      </div>

      <div class="px-6 py-4 border-t border-gold-line shrink-0 flex justify-end">
        <button
          type="button"
          @click="startCreate"
          class="flex items-center gap-1.5 px-4 py-2 text-sm font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
        >
          <Plus class="w-4 h-4" />
          新增标签
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
}
.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(156, 163, 175, 0.4);
  border-radius: 10px;
}
.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(107, 114, 128, 0.6);
}
</style>
