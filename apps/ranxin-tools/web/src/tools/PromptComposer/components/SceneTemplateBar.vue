<script setup lang="ts">
import { FolderOpen, X } from "@lucide/vue";
import { ref } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { useToast } from "@/composables/useToast";
import type { SceneSession } from "../sceneSession";

const { session } = defineProps<{ session: SceneSession }>();
const templates = session.graph.templates;
const name = ref("");
const pickerOpen = ref(false);
const toast = useToast();

function save(): void {
  const template = session.graph.saveTemplate(name.value);
  if (!template) {
    toast.error("请先填写模板名称");
    return;
  }
  name.value = "";
  toast.success(`已保存模板：${template.name}`);
}

function load(id: string): void {
  const template = session.graph.loadTemplate(id);
  if (!template) return;
  session.scene.replaceState(template.state);
  session.graph.restore(template.graph);
  session.graph.pendingSource.value = null;
  pickerOpen.value = false;
  toast.success(`已加载模板：${template.name}`);
}

async function remove(id: string): Promise<void> {
  const template = session.graph.loadTemplate(id);
  if (!template) return;
  const ok = await useConfirm({
    title: "删除模板",
    message: `确定删除「${template.name}」吗？`,
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  await session.graph.removeTemplate(id);
  toast.success("模板已删除");
}

function savedAt(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("zh-CN", { hour12: false });
}
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-white/75 px-4 py-2.5 backdrop-blur"
  >
    <span class="text-xs font-semibold text-slate-600">模板</span>
    <input
      v-model="name"
      aria-label="模板名称"
      maxlength="24"
      placeholder="模板名"
      class="w-28 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
      @keydown.enter="save"
    >
    <button
      type="button"
      class="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
      @click="save"
    >
      保存
    </button>
    <button
      type="button"
      class="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
      @click="pickerOpen = true"
    >
      <FolderOpen :size="14" />选择模板
    </button>
    <span class="ml-auto text-[11px] text-slate-400">拖端口连线决定提示词顺序</span>
  </div>

  <Teleport to="body">
    <div
      v-if="pickerOpen"
      role="dialog"
      aria-modal="true"
      aria-label="选择模板"
      tabindex="-1"
      class="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm"
      @click.self="pickerOpen = false"
      @keydown.esc="pickerOpen = false"
    >
      <div
        class="flex max-h-[82vh] w-full max-w-3xl flex-col rounded-3xl border border-white/70 bg-white/80 p-5 shadow-2xl backdrop-blur-2xl"
      >
        <header class="flex items-center gap-3">
          <h2 class="text-base font-semibold text-slate-800">模板库</h2>
          <span class="text-xs text-slate-400">{{ templates.length }} 个模板</span>
          <button
            type="button"
            aria-label="关闭"
            class="ml-auto text-slate-400 hover:text-slate-700"
            @click="pickerOpen = false"
          >
            <X :size="18" />
          </button>
        </header>

        <p v-if="!templates.length" class="py-12 text-center text-sm text-slate-400">
          还没有保存的模板，先在上方输入名称并保存。
        </p>
        <div v-else class="mt-4 grid grid-cols-3 gap-3 overflow-y-auto pr-1">
          <article
            v-for="template in templates"
            :key="template.id"
            class="flex min-h-28 flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white/85 p-3 shadow-sm"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-slate-800">{{ template.name }}</p>
              <p class="mt-1 text-[11px] text-slate-400">{{ savedAt(template.savedAt) }}</p>
            </div>
            <div class="flex items-center justify-end gap-2">
              <button
                type="button"
                class="rounded-xl bg-[#0a84ff] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0070e0]"
                @click="load(template.id)"
              >
                加载
              </button>
              <button
                type="button"
                class="rounded-xl px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                @click="remove(template.id)"
              >
                删除
              </button>
            </div>
          </article>
        </div>
      </div>
    </div>
  </Teleport>
</template>
