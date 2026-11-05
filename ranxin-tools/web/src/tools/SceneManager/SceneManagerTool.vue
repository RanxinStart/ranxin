<script setup lang="ts">
import { Edit, Plus, Settings, Sparkles, Trash2 } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import type {
  PromptItem,
  PromptItemDetailResult,
  PromptItemPayload,
} from "@/popup/scene-manager/types";

const items = ref<PromptItem[]>([]);
const loading = ref(true);

onMounted(async () => {
  await fetchItems();
});

async function fetchItems() {
  loading.value = true;
  try {
    items.value = (await apiClient.get("/prompt-items")) as PromptItem[];
  } catch (e) {
    console.error(e);
  } finally {
    loading.value = false;
  }
}

function decodeHtmlEntities(raw: string | null | undefined): string {
  if (!raw) return "";
  const textarea = document.createElement("textarea");
  textarea.innerHTML = raw;
  return textarea.value;
}

function formatDate(raw?: string): string {
  if (!raw) return "";
  return new Date(raw).toLocaleDateString();
}

async function openCreateDialog() {
  const result = (await useFunctionComponent({
    component: (await import("@/popup/scene-manager/SceneDialog.vue")).default,
  })) as PromptItemPayload | null;
  if (result) {
    try {
      await apiClient.post("/prompt-items", result);
      await fetchItems();
    } catch (e) {
      console.error("Failed to create prompt item", e);
    }
  }
}

async function openEditDialog(item: PromptItem) {
  const result = (await useFunctionComponent({
    component: (await import("@/popup/scene-manager/SceneDialog.vue")).default,
    props: { item },
  })) as PromptItemPayload | null;
  if (result) {
    try {
      await apiClient.put(`/prompt-items/${item.id}`, result);
      await fetchItems();
    } catch (e) {
      console.error("Failed to update prompt item", e);
    }
  }
}

async function handleForkItem(item: PromptItem) {
  const result = (await useFunctionComponent({
    component: (await import("@/popup/scene-manager/SceneDialog.vue")).default,
    props: { forkFrom: item },
  })) as PromptItemPayload | null;
  if (result) {
    try {
      await apiClient.post("/prompt-items", result);
      await fetchItems();
    } catch (e) {
      console.error("Failed to fork prompt item", e);
    }
  }
}

async function handleDeleteItem(id: string) {
  const ok = await useConfirm({
    title: "删除 Prompt Item",
    message: "确定要删除这个 Prompt Item 吗？这会同时删除所有子结果和关联图片。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-items/${id}`);
    await fetchItems();
  } catch (e) {
    console.error("Delete failed", e);
  }
}

async function openItemDetail(item: PromptItem) {
  const result = (await useFunctionComponent({
    component: (await import("./components/PromptItemDetail.vue")).default,
    props: { item },
  })) as PromptItemDetailResult | null;
  if (result?.refresh) {
    await fetchItems();
    if (result.openItem) {
      const target = result.openItem;
      const found = items.value.find((i) => i.id === target.id);
      if (found) {
        openItemDetail(found);
      }
    }
    if (result.forkFrom) {
      await handleForkItem(result.forkFrom);
    }
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- 标题栏操作按钮：通过 Teleport 放到 ToolWrapper 标题同一行 -->
    <Teleport to="#tool-header-actions">
      <button
        type="button"
        @click="openCreateDialog"
        class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-lg hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm focus:outline-none"
      >
        <Plus class="w-4 h-4" />
        新建
      </button>
    </Teleport>

    <!-- 加载骨架屏 -->
    <div v-if="loading" class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="i in 3"
        :key="i"
        class="animate-pulse bg-white/30 dark:bg-black/10 backdrop-blur-md rounded-2xl h-44 border border-white/20 dark:border-white/5"
      />
    </div>

    <!-- 空状态 -->
    <div v-else-if="items.length === 0" class="text-center py-16 animate-fade-in">
      <div
        class="w-16 h-16 mx-auto bg-gray-50/50 dark:bg-gray-800/50 rounded-full flex items-center justify-center mb-4 shadow-sm border border-white/40 dark:border-white/5"
      >
        <Settings class="w-8 h-8 text-gray-400 dark:text-gray-500" />
      </div>
      <p class="text-gray-500 dark:text-gray-400 text-sm font-medium">
        还没有任何 Prompt Item，点击右上角新建一个吧
      </p>
    </div>

    <!-- Prompt Item 卡片网格 -->
    <div
      v-else
      class="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"
    >
      <article
        v-for="item in items"
        :key="item.id"
        @click="openItemDetail(item)"
        @keydown.self.enter="openItemDetail(item)"
        @keydown.self.space.prevent="openItemDetail(item)"
        class="group relative flex flex-col bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-5 border border-white/40 dark:border-white/10 hover:bg-white/70 dark:hover:bg-[#12132b]/70 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300 cursor-pointer overflow-hidden"
      >
        <!-- 顶部：标题 + 日期 -->
        <div class="flex items-start justify-between gap-3 mb-3">
          <h4
            class="text-base font-bold text-gray-900 dark:text-gray-100 truncate"
            :title="item.name"
          >
            {{ item.name }}
          </h4>
          <span class="text-[11px] text-gray-400 dark:text-gray-500 shrink-0 mt-1">
            {{ formatDate(item.updated_at) }}
          </span>
        </div>

        <!-- 中部：Prompt 预览 -->
        <div class="flex-1 min-h-0 mb-4">
          <p
            v-if="item.current_prompt"
            class="text-sm text-gray-600 dark:text-gray-300 leading-relaxed line-clamp-4"
            :title="decodeHtmlEntities(item.current_prompt)"
          >
            {{ decodeHtmlEntities(item.current_prompt) }}
          </p>
          <p v-else class="text-sm text-gray-400 dark:text-gray-500 italic">暂无 Prompt</p>
        </div>

        <!-- 底部：结果数 + 操作按钮 -->
        <div
          class="flex items-center justify-between pt-3 border-t border-gray-200/30 dark:border-white/5"
        >
          <span class="text-[11px] text-gray-400 dark:text-gray-500">
            {{ item.result_count || 0 }}
            个结果
          </span>
          <div class="flex items-center gap-0.5">
            <button
              type="button"
              @click.stop="openEditDialog(item)"
              class="p-1.5 rounded-md text-gray-400 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
              title="编辑"
            >
              <Edit class="w-4 h-4" />
            </button>
            <button
              type="button"
              @click.stop="handleForkItem(item)"
              class="p-1.5 rounded-md text-gray-400 hover:text-purple-500 hover:bg-purple-500/10 transition-colors"
              title="基于此 Prompt 新建"
            >
              <Sparkles class="w-4 h-4" />
            </button>
            <button
              type="button"
              @click.stop="handleDeleteItem(item.id)"
              class="p-1.5 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
              title="删除"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
