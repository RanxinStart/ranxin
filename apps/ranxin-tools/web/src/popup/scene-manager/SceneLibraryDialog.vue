<script setup lang="ts">
import { Edit, Plus, Settings, Sparkles, Trash2, X } from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, onMounted, ref } from "vue";
import { apiClient } from "@/composables/useApi";
import { useConfirm } from "@/composables/useConfirm";
import PromptItemDetail from "@/tools/SceneManager/components/PromptItemDetail.vue";
import SceneDialog from "./SceneDialog.vue";
import {
  type PromptItem,
  type PromptItemDetailResult,
  type PromptItemPayload,
  SCENE_CATEGORIES,
  type SceneCategory,
} from "./types";

const props = defineProps<{
  category: SceneCategory;
}>();

const visible = usePopupVisible();
const { close } = usePopupMethods();

const items = ref<PromptItem[]>([]);
const loading = ref(true);
const changed = ref(false);

const categoryLabel = computed(
  () => SCENE_CATEGORIES.find((c) => c.value === props.category)?.label || "场景模板",
);

const filteredItems = computed(() =>
  items.value.filter((i) => (i.category || "text2image") === props.category),
);

onMounted(async () => {
  await fetchItems();
});

async function fetchItems() {
  loading.value = true;
  try {
    items.value = ((await apiClient.get("/prompt-items")) as PromptItem[]) || [];
  } catch (e) {
    console.error("Failed to load prompt items", e);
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

function handleClose() {
  close(changed.value ? { changed: true } : undefined);
}

async function openCreateDialog() {
  const result = (await useFunctionComponent({
    component: SceneDialog,
    props: { category: props.category },
  })) as PromptItemPayload | null;
  if (!result) return;
  try {
    await apiClient.post("/prompt-items", result);
    changed.value = true;
    await fetchItems();
  } catch (e) {
    console.error("Failed to create prompt item", e);
  }
}

async function openEditDialog(item: PromptItem) {
  const result = (await useFunctionComponent({
    component: SceneDialog,
    props: { item },
  })) as PromptItemPayload | null;
  if (!result) return;
  try {
    await apiClient.put(`/prompt-items/${item.id}`, result);
    changed.value = true;
    await fetchItems();
  } catch (e) {
    console.error("Failed to update prompt item", e);
  }
}

async function handleForkItem(item: PromptItem) {
  const result = (await useFunctionComponent({
    component: SceneDialog,
    props: { forkFrom: item },
  })) as PromptItemPayload | null;
  if (!result) return;
  try {
    await apiClient.post("/prompt-items", result);
    changed.value = true;
    await fetchItems();
  } catch (e) {
    console.error("Failed to fork prompt item", e);
  }
}

async function handleDeleteItem(id: string) {
  const ok = await useConfirm({
    title: "删除场景模板",
    message: "确定要删除这个场景模板吗？这会同时删除所有结果和关联图片。",
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  try {
    await apiClient.delete(`/prompt-items/${id}`);
    changed.value = true;
    await fetchItems();
  } catch (e) {
    console.error("Delete failed", e);
  }
}

async function openItemDetail(item: PromptItem) {
  const result = (await useFunctionComponent({
    component: PromptItemDetail,
    props: { item },
  })) as PromptItemDetailResult | null;
  if (!result) return;

  changed.value = true;
  await fetchItems();

  if (result.openItem) {
    const found = items.value.find((i) => i.id === result.openItem?.id);
    if (found) await openItemDetail(found);
  }
  if (result.forkFrom) {
    await handleForkItem(result.forkFrom);
  }
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    aria-modal="true"
    aria-label="场景模板"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 backdrop-blur-md animate-fade-in"
    @click.self="handleClose"
    @keydown.self.enter="handleClose"
    @keydown.self.space.prevent="handleClose"
  >
    <div
      class="w-full max-w-5xl h-[82vh] relative animate-slide-up flex flex-col bg-[rgba(253,250,244,0.95)] backdrop-blur-lg rounded-[3px] shadow-dialog border border-gold-line overflow-hidden"
    >
      <!-- 固定头部 -->
      <div
        class="flex items-center justify-between px-6 py-4 border-b border-gold-line shrink-0 bg-ink/[0.04]"
      >
        <div class="min-w-0">
          <h3 class="text-lg font-serif font-semibold text-ink tracking-wide">
            场景模板 · {{ categoryLabel }}
          </h3>
          <p class="text-xs text-ink-mute mt-1">
            场景是结果的归属来源；主界面只平铺结果，这里用于维护 Prompt 模板。
          </p>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            @click="openCreateDialog"
            class="flex items-center gap-1.5 px-3 py-1.5 bg-sky/10 text-sky text-sm font-medium rounded-[3px] hover:bg-sky/20 transition-colors"
          >
            <Plus class="w-4 h-4" />
            新建场景
          </button>
          <button
            type="button"
            @click="handleClose"
            class="p-2 bg-ink/[0.04] hover:bg-ink/[0.08] text-ink-dim rounded-full transition-colors"
          >
            <X class="w-5 h-5" />
          </button>
        </div>
      </div>

      <!-- 独立滚动主体 -->
      <div class="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-6">
        <div v-if="loading" class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <div
            v-for="i in 3"
            :key="i"
            class="animate-pulse bg-ink/[0.04] rounded-[3px] h-44 border border-gold-line"
          />
        </div>

        <div
          v-else-if="filteredItems.length === 0"
          class="h-full flex flex-col items-center justify-center text-ink-mute py-16"
        >
          <Settings class="w-14 h-14 mb-3 opacity-30" />
          <p class="text-sm">这个分类还没有场景模板</p>
          <p class="text-xs mt-1">新建场景后，即可在场景内沉淀结果</p>
        </div>

        <div v-else class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="item in filteredItems"
            :key="item.id"
            @click="openItemDetail(item)"
            @keydown.self.enter="openItemDetail(item)"
            @keydown.self.space.prevent="openItemDetail(item)"
            class="group relative flex flex-col bg-white/60 backdrop-blur-lg rounded-[3px] p-5 border border-gold-line hover:bg-white/80 hover:shadow-glass hover:-translate-y-0.5 transition-all duration-300 cursor-pointer overflow-hidden"
          >
            <div class="flex items-start justify-between gap-3 mb-3">
              <h4 class="text-base font-bold text-ink font-serif truncate" :title="item.name">
                {{ item.name }}
              </h4>
              <span class="text-[11px] text-ink-mute shrink-0 mt-1">
                {{ formatDate(item.updated_at) }}
              </span>
            </div>

            <div class="flex-1 min-h-0 mb-4">
              <p
                v-if="item.current_prompt"
                class="text-sm text-ink-dim leading-relaxed line-clamp-4"
                :title="decodeHtmlEntities(item.current_prompt)"
              >
                {{ decodeHtmlEntities(item.current_prompt) }}
              </p>
              <p v-else class="text-sm text-ink-mute italic">暂无 Prompt</p>
            </div>

            <div class="flex items-center justify-between pt-3 border-t border-gold-line">
              <span class="text-[11px] text-ink-mute">
                {{ item.result_count || 0 }}
                个结果
              </span>
              <div class="flex items-center gap-0.5">
                <button
                  type="button"
                  @click.stop="openEditDialog(item)"
                  class="p-1.5 rounded-[2px] text-ink-mute hover:text-sky hover:bg-sky/10 transition-colors"
                  title="编辑"
                >
                  <Edit class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  @click.stop="handleForkItem(item)"
                  class="p-1.5 rounded-[2px] text-ink-mute hover:text-sakura hover:bg-sakura/10 transition-colors"
                  title="基于此 Prompt 新建"
                >
                  <Sparkles class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  @click.stop="handleDeleteItem(item.id)"
                  class="p-1.5 rounded-[2px] text-ink-mute hover:text-rose-700 hover:bg-rose-500/10 transition-colors"
                  title="删除"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- 固定底部 -->
      <div
        class="px-6 py-3 border-t border-gold-line shrink-0 flex items-center justify-between text-[11px] text-ink-mute"
      >
        <span>{{ filteredItems.length }} 个场景模板</span>
        <span>点击卡片进入场景详情，新建结果</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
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
