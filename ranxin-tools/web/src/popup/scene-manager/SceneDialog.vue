<script setup lang="ts">
import { Layers, X } from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, ref } from "vue";
import BaseSelect from "@/components/BaseSelect.vue";
import PrePromptManager from "./PrePromptManager.vue";
import {
  type PrePrompt,
  type PrePromptManagerResult,
  type PromptItem,
  SCENE_CATEGORIES,
  type SceneCategory,
} from "./types";

const props = defineProps<{
  item?: PromptItem | null;
  forkFrom?: PromptItem | null;
  /** 新建时的默认分类（通常取当前激活的 Tab） */
  category?: SceneCategory;
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

const source = computed(() => props.forkFrom || props.item);
const isEdit = computed(() => !!props.item && !props.forkFrom);

const categoryOptions = SCENE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }));

const formData = ref({
  name: source.value?.name ? `${source.value.name} (迭代)` : "",
  description: source.value?.description || "",
  current_prompt: source.value?.current_prompt || "",
  pre_prompt_id: source.value?.pre_prompt_id || (null as string | null),
  category: (source.value?.category || props.category || "text2image") as SceneCategory,
});

const prePrompts = ref<PrePrompt[]>([]);

const selectedPrePrompt = computed(() => {
  if (!formData.value.pre_prompt_id) return null;
  return prePrompts.value.find((p) => p.id === formData.value.pre_prompt_id) || null;
});

async function openPrePromptManager() {
  const result = (await useFunctionComponent({
    component: PrePromptManager,
    props: { selectedPrePromptId: formData.value.pre_prompt_id },
  })) as PrePromptManagerResult | null;
  if (result) {
    formData.value.pre_prompt_id = result.selectedId ?? null;
    if (result.prePrompts) {
      prePrompts.value = result.prePrompts;
    }
  }
}

function clearPrePrompt() {
  formData.value.pre_prompt_id = null;
}

function setCategory(value: string | number | null) {
  const matched = SCENE_CATEGORIES.find((c) => c.value === value);
  if (matched) formData.value.category = matched.value;
}

function save() {
  if (!formData.value.name.trim()) return;
  confirm({
    name: formData.value.name,
    description: formData.value.description,
    current_prompt: formData.value.current_prompt,
    pre_prompt_id: formData.value.pre_prompt_id,
    category: formData.value.category,
  });
}
</script>

<template>
  <div
    v-if="visible"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/30 backdrop-blur-md animate-fade-in"
  >
    <div
      class="w-full max-w-2xl relative animate-slide-up flex flex-col max-h-[90vh] bg-[rgba(253,250,244,0.95)] backdrop-blur-lg rounded-[3px] shadow-dialog border border-gold-line overflow-hidden"
    >
      <!-- 头部 -->
      <div class="flex items-center justify-between px-6 py-5 border-b border-gold-line">
        <h3 class="text-lg font-serif font-semibold text-ink tracking-wide">
          {{ isEdit ? "编辑 Prompt Item" : "新建 Prompt Item" }}
        </h3>
        <button
          type="button"
          @click="close(undefined)"
          class="p-1.5 bg-ink/[0.06] hover:bg-ink/10 text-ink-dim rounded-full transition-colors focus:outline-none"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      <!-- 表单主体 -->
      <div class="p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
        <div>
          <label for="scene-name" class="block text-sm font-medium text-ink-dim mb-2"
            >名称 <span class="text-rose-700">*</span></label
          >
          <input
            id="scene-name"
            v-model="formData.name"
            type="text"
            class="w-full bg-white/70 border border-gold-line rounded-[2px] px-4 py-3 text-ink focus:bg-paper-soft focus:border-gold/50 focus:ring-1 focus:ring-gold/25 outline-none transition-all placeholder:text-ink-mute"
            placeholder="例如：日系校园角色扮演"
          >
        </div>

        <div>
          <label for="scene-description" class="block text-sm font-medium text-ink-dim mb-2"
            >描述</label
          >
          <textarea
            id="scene-description"
            v-model="formData.description"
            rows="2"
            class="w-full bg-white/70 border border-gold-line rounded-[2px] px-4 py-3 text-ink focus:bg-paper-soft focus:border-gold/50 focus:ring-1 focus:ring-gold/25 outline-none transition-all placeholder:text-ink-mute resize-none"
            placeholder="简单描述这个 Prompt Item 的用途..."
          ></textarea>
        </div>

        <div>
          <div class="block text-sm font-medium text-ink-dim mb-2">分类</div>
          <BaseSelect
            :model-value="formData.category"
            :options="categoryOptions"
            @update:model-value="setCategory"
          />
        </div>

        <div>
          <label for="scene-current-prompt" class="block text-sm font-medium text-ink-dim mb-2"
            >当前 Prompt</label
          >
          <textarea
            id="scene-current-prompt"
            v-model="formData.current_prompt"
            rows="8"
            class="w-full bg-white/70 border border-gold-line rounded-[2px] px-4 py-3 text-ink focus:bg-paper-soft focus:border-gold/50 focus:ring-1 focus:ring-gold/25 outline-none transition-all font-mono text-sm placeholder:text-ink-mute"
            placeholder="输入当前使用的 Prompt..."
          ></textarea>
        </div>

        <div>
          <div class="block text-sm font-medium text-ink-dim mb-2">前置 Prompt</div>

          <button
            type="button"
            @click="openPrePromptManager"
            class="w-full flex items-center gap-2.5 px-4 py-2.5 bg-white/60 border border-gold-line hover:border-gold/40 rounded-[3px] transition-colors group"
          >
            <Layers
              class="w-4 h-4 text-ink-mute group-hover:text-gold transition-colors shrink-0"
            />
            <div class="flex-1 text-left min-w-0">
              <div class="text-[10px] text-ink-mute font-semibold uppercase tracking-wider">
                前置 Prompt
              </div>
              <div
                class="text-sm font-medium truncate"
                :class="selectedPrePrompt ? 'text-ink' : 'text-ink-mute'"
              >
                {{ selectedPrePrompt?.title || "点击选择前置 Prompt" }}
              </div>
            </div>
            <button
              v-if="selectedPrePrompt"
              type="button"
              @click.stop="clearPrePrompt"
              class="p-1 hover:bg-ink/[0.06] rounded-full text-ink-mute hover:text-ink transition-colors shrink-0"
              title="清除选择"
            >
              <X class="w-4 h-4" />
            </button>
          </button>
        </div>
      </div>

      <!-- 底部按钮 -->
      <div
        class="px-6 py-5 bg-white/40 flex justify-end gap-3 border-t border-gold-line rounded-b-[3px]"
      >
        <button
          type="button"
          @click="close(undefined)"
          class="px-6 py-2.5 text-sky font-semibold hover:bg-sky/10 rounded-[2px] transition-colors focus:outline-none"
        >
          取消
        </button>
        <button
          type="button"
          @click="save"
          class="px-6 py-2.5 bg-gold hover:bg-gold/85 text-white font-semibold rounded-[2px] transition-all shadow-glass focus:outline-none"
        >
          {{ isEdit ? "保存修改" : "立即创建" }}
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
