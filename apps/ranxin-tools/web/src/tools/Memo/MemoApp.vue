<script setup lang="ts">
import { Check, ClipboardCopy, Pencil, Plus, Trash2, X } from "@lucide/vue";
import { useClipboard } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import type { Memo } from "@/composables/useMemos";
import { useMemos } from "@/composables/useMemos";
import { useToast } from "@/composables/useToast";

const { memos, loading, error, ensureLoaded, add, update, remove } = useMemos();
const toast = useToast();
const { copy } = useClipboard({ legacy: true });

const title = ref("");
const content = ref("");
const editingId = ref<string | null>(null);
const submitting = ref(false);

const canSubmit = computed(() => content.value.trim().length > 0 && !submitting.value);

// 首次打开时从数据库加载，模块级单例保证多窗口共享同一份数据
onMounted(() => {
  void ensureLoaded();
});

function resetForm() {
  title.value = "";
  content.value = "";
  editingId.value = null;
}

async function submit() {
  if (!canSubmit.value) {
    toast.error("请先写下备忘录内容");
    return;
  }
  submitting.value = true;
  try {
    if (editingId.value) {
      const ok = await update(editingId.value, title.value, content.value);
      toast[ok ? "success" : "error"](ok ? "已保存修改" : "保存失败，请重试");
      if (ok) resetForm();
    } else {
      const created = await add(title.value, content.value);
      if (created) {
        toast.success("已新增备忘录");
        resetForm();
      } else {
        toast.error("新增失败，请重试");
      }
    }
  } finally {
    submitting.value = false;
  }
}

function startEdit(memo: Memo) {
  editingId.value = memo.id;
  title.value = memo.title;
  content.value = memo.content;
}

function cancelEdit() {
  resetForm();
}

async function removeMemo(memo: Memo) {
  if (await remove(memo.id)) {
    if (editingId.value === memo.id) resetForm();
    toast.success("已删除备忘录");
  } else {
    toast.error("删除失败，请重试");
  }
}

async function copyMemo(memo: Memo) {
  const text = memo.title ? `${memo.title}\n\n${memo.content}` : memo.content;
  try {
    await copy(text);
    toast.success("已复制备忘录内容");
  } catch {
    toast.error("复制失败，请手动选中文本");
  }
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
</script>

<template>
  <div
    class="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col gap-4 p-5 text-slate-700 sm:p-7"
  >
    <header class="shrink-0">
      <h1 class="text-xl font-semibold text-slate-900">备忘录</h1>
      <p class="mt-1 text-sm text-slate-500">记录待办与灵感，可随时修改、复制或删除。</p>
    </header>

    <section class="shrink-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-medium text-slate-700">
          {{ editingId ? "编辑备忘录" : "新增备忘录" }}
        </h2>
        <button
          v-if="editingId"
          type="button"
          class="flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
          @click="cancelEdit"
        >
          <X class="h-3.5 w-3.5" />取消编辑
        </button>
      </div>
      <input
        v-model="title"
        type="text"
        aria-label="备忘录标题"
        placeholder="标题（可选）"
        class="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-slate-400"
      >
      <textarea
        v-model="content"
        aria-label="备忘录内容"
        placeholder="写下你想记住的内容…"
        class="mt-2 min-h-24 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:border-slate-400"
      />
      <div class="mt-3 flex justify-end">
        <button
          type="button"
          :disabled="!canSubmit"
          class="flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          @click="submit"
        >
          <Check v-if="editingId" class="h-4 w-4" />
          <Plus v-else class="h-4 w-4" />
          {{ editingId ? "保存修改" : "新增" }}
        </button>
      </div>
    </section>

    <p v-if="error" role="alert" class="shrink-0 text-sm text-rose-600">加载失败：{{ error }}</p>

    <div class="min-h-0 flex-1 overflow-y-auto pb-2">
      <p
        v-if="loading && !memos.length"
        class="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400"
      >
        正在加载备忘录…
      </p>
      <p
        v-else-if="!memos.length"
        class="rounded-xl border border-dashed border-slate-200 py-10 text-center text-sm text-slate-400"
      >
        还没有备忘录，先在上方写一条吧。
      </p>
      <ul v-else class="space-y-3">
        <li
          v-for="memo in memos"
          :key="memo.id"
          class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          :class="{ 'ring-2 ring-slate-400': editingId === memo.id }"
        >
          <div class="flex items-start justify-between gap-3">
            <h3 class="min-w-0 break-words text-sm font-semibold text-slate-900">
              {{ memo.title || "无标题" }}
            </h3>
            <time class="shrink-0 text-[11px] text-slate-400">{{
              formatTime(memo.updated_at)
            }}</time>
          </div>
          <p class="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-600">
            {{ memo.content }}
          </p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              class="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
              @click="startEdit(memo)"
            >
              <Pencil class="h-3.5 w-3.5" />编辑
            </button>
            <button
              type="button"
              class="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
              @click="copyMemo(memo)"
            >
              <ClipboardCopy class="h-3.5 w-3.5" />复制
            </button>
            <button
              type="button"
              class="flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs text-rose-600 hover:bg-rose-50"
              @click="removeMemo(memo)"
            >
              <Trash2 class="h-3.5 w-3.5" />删除
            </button>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
