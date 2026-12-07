<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { inject, ref } from "vue";
import { useToast } from "@/composables/useToast";
import { requestAppCapability } from "@/desktop/requestAppCapability";
import { appContextKey } from "@/desktop/types";
import PromptResultDialog from "@/popup/prompt-composer/PromptResultDialog.vue";
import { usePromptActions } from "../composables/usePromptActions";

const props = defineProps<{ prompt: string; ios?: boolean }>();

// 桌面应用内走能力调用；旧 /tool/:id 入口没有 AppContext，保留原有直接写入路径
const app = inject(appContextKey, null);

const toast = useToast();
const {
  copyText,
  createResult: legacyCreateResult,
  needsScene,
  goSceneManager,
} = usePromptActions(() => props.prompt);
const busy = ref(false);
const error = ref("");

async function viewResult(): Promise<void> {
  await useFunctionComponent({
    component: PromptResultDialog,
    props: { text: props.prompt, readonly: true },
  });
}

async function createResult(): Promise<void> {
  if (!props.prompt.trim() || busy.value) return;
  if (!app) {
    legacyCreateResult();
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    const raw = await requestAppCapability(app, "scene-manager", "create-result.v1", props.prompt);
    const outcome = raw as { created?: unknown; reason?: unknown } | null;
    if (outcome?.created === true) {
      toast.success("已创建结果并联动到场景参数管理器");
    } else if (outcome?.reason === "no-scene") {
      error.value = "还没有可归属的场景，请先新建场景。";
    } else {
      error.value = "未创建结果，可能已取消。";
    }
  } catch {
    error.value = "场景管理器能力不可用，请先打开它。";
  } finally {
    busy.value = false;
  }
}

function openSceneManager(): void {
  if (app) app.open("scene-manager", { prompt: props.prompt });
  else goSceneManager();
}
</script>

<template>
  <div v-if="ios" class="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-900/5">
    <div class="flex items-center justify-between">
      <span class="text-sm font-semibold text-slate-800">结果提示词</span
      ><span class="text-xs text-slate-400">{{ prompt.length }} 字</span>
    </div>
    <div
      class="min-h-32 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-2xl bg-slate-50 p-4 text-sm leading-6 text-slate-600"
    >
      {{ prompt || "选择具体值后，组合结果会出现在这里。" }}
    </div>
    <div class="grid grid-cols-2 gap-2">
      <button
        type="button"
        class="rounded-xl bg-slate-100 px-3 py-3 text-sm font-semibold text-slate-700 disabled:opacity-40"
        :disabled="!prompt.trim()"
        @click="copyText"
      >
        复制
      </button><button
        type="button"
        class="rounded-xl bg-indigo-600 px-3 py-3 text-sm font-semibold text-white disabled:opacity-40"
        :disabled="!prompt.trim() || busy"
        @click="createResult"
      >
        {{ busy ? "创建中…" : "创建结果" }}
      </button>
    </div>
    <button
      type="button"
      class="w-full py-1 text-sm text-indigo-600 disabled:opacity-40"
      :disabled="!prompt.trim()"
      @click="viewResult"
    >
      查看完整结果
    </button>
    <p v-if="error" class="text-xs text-rose-600">{{ error }}</p>
    <button
      v-if="error || (!app && needsScene)"
      type="button"
      class="text-sm text-indigo-600"
      @click="openSceneManager"
    >
      打开场景管理器
    </button>
  </div>
  <div v-else class="flex h-full flex-col gap-3">
    <div class="rounded-button border border-gold-line/50 bg-paper p-3">
      <p class="text-xs text-ink-dim">结果由所选值按分类顺序拼接，不添加额外文案。</p>
      <p class="mt-1 font-mono text-[11px] text-ink-mute">{{ prompt.length }} 字</p>
    </div>

    <button
      type="button"
      class="rounded-button border border-gold-line/70 px-3 py-2 text-left text-xs text-ink hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
      :disabled="!prompt.trim()"
      @click="viewResult"
    >
      查看完整结果 →
    </button>

    <div class="mt-auto space-y-2 border-t border-gold-line/40 pt-3">
      <button
        type="button"
        class="w-full rounded-button border border-gold-line/70 px-3 py-2 text-xs text-ink hover:border-gold hover:text-gold disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="!prompt.trim()"
        @click="copyText"
      >
        复制
      </button>
      <button
        type="button"
        class="w-full rounded-button border border-gold bg-gold/10 px-3 py-2 text-xs text-gold hover:bg-gold/20 disabled:cursor-not-allowed disabled:opacity-40"
        :disabled="!prompt.trim() || busy"
        @click="createResult"
      >
        {{ busy ? "创建中…" : "创建结果" }}
      </button>
      <p v-if="error" class="text-xs text-sakura-deep">{{ error }}</p>
      <button
        v-if="error || (!app && needsScene)"
        type="button"
        class="w-full rounded-button border border-sakura/40 px-3 py-2 text-xs text-sakura-deep hover:bg-sakura/10"
        @click="openSceneManager"
      >
        打开场景管理器
      </button>
    </div>
  </div>
</template>
