<script setup lang="ts">
import {
  Check,
  CircleAlert,
  Film,
  Image as ImageIcon,
  Images,
  Layers,
  Video,
  X,
} from "@lucide/vue";
import { useFunctionComponent, usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { computed, ref } from "vue";
import PrePromptManager from "./PrePromptManager.vue";
import {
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

const formData = ref({
  name: source.value?.name ? `${source.value.name} (迭代)` : "",
  description: source.value?.description || "",
  current_prompt: source.value?.current_prompt || "",
  pre_prompt: source.value?.pre_prompt || "",
  category: (source.value?.category || props.category || "text2image") as SceneCategory,
});

const nameTouched = ref(false);

/** 分类图标：让分类选择从下拉变为可辨识的卡片 */
const CATEGORY_ICONS = {
  text2image: ImageIcon,
  image2image: Images,
  video: Video,
  gif: Film,
} as const;

function categoryIcon(value: string) {
  return CATEGORY_ICONS[value as keyof typeof CATEGORY_ICONS] || ImageIcon;
}

const activeCategoryMeta = computed(
  () => SCENE_CATEGORIES.find((c) => c.value === formData.value.category) || SCENE_CATEGORIES[0],
);

// 正文 / 前置切换：默认展示正文
const activePromptTab = ref<"current" | "pre">("current");
const activePromptText = computed({
  get: () =>
    activePromptTab.value === "current" ? formData.value.current_prompt : formData.value.pre_prompt,
  set: (value: string) => {
    if (activePromptTab.value === "current") {
      formData.value.current_prompt = value;
    } else {
      formData.value.pre_prompt = value;
    }
  },
});

const canSave = computed(() => formData.value.name.trim().length > 0);

/** 从库中选择前置：直接覆盖当前前置文本，保存时一并提交 */
async function openPrePromptManager() {
  const result = (await useFunctionComponent({
    component: PrePromptManager,
    props: { mode: "pick" },
  })) as PrePromptManagerResult | null;
  if (!result) return;
  if (!result.selectedId) {
    formData.value.pre_prompt = "";
    return;
  }
  const picked = result.prePrompts?.find((p) => p.id === result.selectedId);
  if (picked) formData.value.pre_prompt = picked.content;
}

function clearPrePrompt() {
  formData.value.pre_prompt = "";
}

function save() {
  nameTouched.value = true;
  if (!canSave.value) return;
  confirm({
    name: formData.value.name,
    description: formData.value.description,
    current_prompt: formData.value.current_prompt,
    pre_prompt: formData.value.pre_prompt,
    category: formData.value.category,
  });
}
</script>

<template>
  <div
    v-if="visible"
    role="dialog"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-ink/30 backdrop-blur-md animate-fade-in"
    @click.self="close(undefined)"
    @keydown.self.enter="close(undefined)"
    @keydown.self.space.prevent="close(undefined)"
  >
    <div
      class="dialog-box w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-slide-up"
    >
      <!-- 头部 -->
      <header
        class="px-6 sm:px-7 pt-5 pb-4 border-b border-gold-line shrink-0 flex items-start justify-between gap-4"
      >
        <div class="flex items-start gap-3.5 min-w-0">
          <div
            class="w-11 h-11 rounded-[3px] bg-gold/[0.08] border border-gold-line grid place-items-center shrink-0"
          >
            <Layers class="w-5 h-5 text-gold" />
          </div>
          <div class="min-w-0">
            <p class="text-[9px] font-semibold tracking-[0.22em] uppercase text-gold/70">
              Scene Template
            </p>
            <h3 class="font-serif text-xl font-bold text-ink leading-tight mt-0.5">
              {{ isEdit ? "编辑场景" : "新建场景" }}
            </h3>
            <p class="text-[11px] text-ink-mute mt-1 truncate">
              维护一套可复用的 Prompt 模板，结果记录从模板派生
            </p>
          </div>
        </div>
        <button
          type="button"
          @click="close(undefined)"
          class="p-1.5 bg-ink/[0.04] hover:bg-ink/[0.1] text-ink-dim rounded-full transition-colors shrink-0"
          title="关闭"
        >
          <X class="w-4.5 h-4.5" />
        </button>
      </header>

      <!-- 双栏主体 -->
      <div
        class="flex-1 min-h-0 grid md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] overflow-y-auto md:overflow-hidden custom-scrollbar"
      >
        <!-- 左：基础信息 + 实时预览 -->
        <section
          class="px-6 sm:px-7 py-6 space-y-6 border-b md:border-b-0 md:border-r border-gold-line bg-white/25 md:overflow-y-auto custom-scrollbar"
        >
          <div>
            <div class="flex items-baseline justify-between mb-2.5">
              <span class="text-xs font-semibold text-ink-dim">分类</span>
              <span class="text-[10px] text-ink-mute">决定出现在首页哪个 Tab</span>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <button
                v-for="option in SCENE_CATEGORIES"
                :key="option.value"
                type="button"
                @click="formData.category = option.value"
                class="group relative text-left px-3 py-2.5 rounded-[3px] border transition-all"
                :class="
                  formData.category === option.value
                    ? 'border-gold/60 bg-gold/[0.08]'
                    : 'border-gold-line bg-white/50 hover:border-gold/35 hover:bg-white/80'
                "
              >
                <div class="flex items-center gap-2">
                  <component
                    :is="categoryIcon(option.value)"
                    class="w-4 h-4 shrink-0"
                    :class="
                      formData.category === option.value
                        ? 'text-gold'
                        : 'text-ink-mute group-hover:text-ink-dim'
                    "
                  />
                  <span
                    class="text-sm font-semibold truncate"
                    :class="formData.category === option.value ? 'text-ink' : 'text-ink-dim'"
                    >{{
                      option.label
                    }}</span
                  >
                  <Check
                    v-if="formData.category === option.value"
                    class="w-3.5 h-3.5 text-gold ml-auto shrink-0"
                  />
                </div>
                <p class="text-[10px] text-ink-mute mt-1 truncate">{{ option.caption }}</p>
              </button>
            </div>
          </div>

          <div class="space-y-4">
            <div>
              <div class="flex items-baseline justify-between mb-1.5">
                <label for="scene-name" class="text-xs font-semibold text-ink-dim"
                  >名称 <span class="text-sakura">*</span></label
                >
                <span class="text-[10px] text-ink-mute tabular-nums"
                  >{{ formData.name.length }}/60</span
                >
              </div>
              <input
                id="scene-name"
                v-model="formData.name"
                type="text"
                maxlength="60"
                @blur="nameTouched = true"
                class="w-full bg-white/70 border rounded-[2px] px-3.5 py-2.5 text-sm text-ink outline-none transition-all placeholder:text-ink-mute focus:bg-paper-soft"
                :class="
                  nameTouched && !canSave
                    ? 'border-sakura/50 focus:border-sakura focus:ring-1 focus:ring-sakura/20'
                    : 'border-gold-line focus:border-gold/50 focus:ring-1 focus:ring-gold/20'
                "
                placeholder="例如：日系校园角色扮演"
              >
              <p
                v-if="nameTouched && !canSave"
                class="flex items-center gap-1 text-[11px] text-sakura mt-1.5"
              >
                <CircleAlert class="w-3.5 h-3.5" />
                请填写场景名称
              </p>
            </div>

            <div>
              <div class="flex items-baseline justify-between mb-1.5">
                <label for="scene-description" class="text-xs font-semibold text-ink-dim"
                  >描述</label
                >
                <span class="text-[10px] text-ink-mute tabular-nums"
                  >{{ formData.description.length }}/200</span
                >
              </div>
              <textarea
                id="scene-description"
                v-model="formData.description"
                rows="3"
                maxlength="200"
                class="w-full bg-white/70 border border-gold-line rounded-[2px] px-3.5 py-2.5 text-sm text-ink outline-none transition-all placeholder:text-ink-mute focus:bg-paper-soft focus:border-gold/50 focus:ring-1 focus:ring-gold/20 resize-none"
                placeholder="简单描述这个模板的用途与适用画面..."
              ></textarea>
            </div>
          </div>

          <!-- 实时预览 -->
          <div
            class="rounded-[3px] border border-gold-line bg-gradient-to-br from-paper-soft to-paper-deep/70 p-4"
          >
            <div class="flex items-center gap-2 mb-2.5">
              <span class="text-[9px] font-semibold tracking-[0.18em] uppercase text-gold/70"
                >Preview</span
              >
              <div class="flex-1 hairline"></div>
            </div>
            <div class="flex items-center gap-2 min-w-0">
              <component :is="categoryIcon(formData.category)" class="w-4 h-4 text-gold shrink-0" />
              <span class="text-sm font-semibold text-ink truncate">{{
                formData.name.trim() || "未命名场景"
              }}</span>
              <span
                class="ml-auto shrink-0 px-1.5 py-0.5 text-[9px] font-semibold rounded-[2px] bg-white/70 border border-gold-line text-ink-dim"
                >{{
                  activeCategoryMeta.label
                }}</span
              >
            </div>
            <p class="text-[11px] text-ink-mute mt-1.5 line-clamp-2 leading-relaxed">
              {{ formData.description.trim() || "暂无描述" }}
            </p>
            <div class="flex items-center gap-2 mt-3 text-[10px] text-ink-mute tabular-nums">
              <span>{{ formData.current_prompt.length }} 字符正文</span>
              <span class="text-gold-line">|</span>
              <span>{{ formData.pre_prompt ? "含前置 Prompt" : "无前置 Prompt" }}</span>
            </div>
          </div>
        </section>

        <!-- 右：Prompt 编辑 -->
        <section
          class="px-6 sm:px-7 py-6 flex flex-col gap-3 md:min-h-0 md:overflow-y-auto custom-scrollbar"
        >
          <div class="flex items-center justify-between gap-3 flex-wrap shrink-0">
            <div class="inline-flex p-0.5 bg-ink/[0.05] border border-gold-line rounded-[3px]">
              <button
                type="button"
                @click="activePromptTab = 'current'"
                class="px-3 py-1.5 text-xs font-semibold rounded-[2px] transition-colors"
                :class="
                  activePromptTab === 'current'
                    ? 'bg-gold text-white'
                    : 'text-ink-dim hover:text-ink'
                "
              >
                正文 Prompt
              </button>
              <button
                type="button"
                @click="activePromptTab = 'pre'"
                class="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[2px] transition-colors"
                :class="
                  activePromptTab === 'pre' ? 'bg-gold text-white' : 'text-ink-dim hover:text-ink'
                "
              >
                <Layers class="w-3.5 h-3.5" />
                前置 Prompt
                <span
                  v-if="formData.pre_prompt"
                  class="w-1.5 h-1.5 rounded-full"
                  :class="activePromptTab === 'pre' ? 'bg-white/80' : 'bg-sky'"
                ></span>
              </button>
            </div>

            <div v-if="activePromptTab === 'pre'" class="flex items-center gap-2">
              <button
                type="button"
                @click="openPrePromptManager"
                class="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-sky/10 text-sky hover:bg-sky/20 rounded-[2px] transition-colors"
              >
                <Layers class="w-3.5 h-3.5" />
                从库中选择
              </button>
              <button
                v-if="formData.pre_prompt"
                type="button"
                @click="clearPrePrompt"
                class="px-2 py-1.5 text-xs font-medium text-ink-mute hover:text-ink transition-colors"
              >
                清空
              </button>
            </div>
          </div>

          <textarea
            id="scene-prompt"
            :key="activePromptTab"
            v-model="activePromptText"
            :placeholder="
              activePromptTab === 'current'
                ? '输入正文 Prompt，描述画面主体、风格与构图...'
                : '选择库中的前置会覆盖这里的内容，也可直接编辑...'
            "
            class="w-full flex-1 min-h-[240px] bg-white/70 border border-gold-line rounded-[2px] px-3.5 py-3 text-sm text-ink outline-none transition-colors resize-none focus:bg-paper-soft focus:border-gold/50 focus:ring-1 focus:ring-gold/20 font-mono leading-relaxed placeholder:text-ink-mute"
          ></textarea>

          <div class="flex items-center justify-between gap-3 text-[10px] text-ink-mute shrink-0">
            <span class="tabular-nums">{{ activePromptText.length }} 字符</span>
            <span>正文与前置在使用时按「前置 + 正文」拼接</span>
          </div>
        </section>
      </div>

      <!-- 底部 -->
      <footer
        class="px-6 sm:px-7 py-4 border-t border-gold-line bg-white/40 shrink-0 flex items-center justify-between gap-3"
      >
        <div class="flex items-center gap-1.5 text-[11px] min-w-0">
          <template v-if="canSave">
            <Check class="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span class="text-ink-mute truncate">信息完整，可以保存</span>
          </template>
          <template v-else>
            <CircleAlert class="w-3.5 h-3.5 text-sakura shrink-0" />
            <span class="text-ink-mute truncate">填写名称后即可保存</span>
          </template>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button
            type="button"
            @click="close(undefined)"
            class="px-4 py-2 text-sm text-ink-dim hover:text-ink hover:bg-ink/[0.04] rounded-[2px] transition-colors"
          >
            取消
          </button>
          <button
            type="button"
            @click="save"
            :disabled="!canSave"
            class="px-5 py-2 text-sm font-semibold bg-gold text-white rounded-[2px] hover:bg-gold/85 transition-colors shadow-glass disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {{ isEdit ? "保存修改" : "创建场景" }}
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>
