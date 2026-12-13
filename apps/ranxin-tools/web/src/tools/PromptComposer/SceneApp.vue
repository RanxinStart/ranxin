<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { inject, onUnmounted, ref, watch } from "vue";
import { useToast } from "@/composables/useToast";
import { requestAppCapability } from "@/desktop/requestAppCapability";
import { appContextKey } from "@/desktop/types";
import PromptResultDialog from "@/popup/prompt-composer/PromptResultDialog.vue";
import { usePromptActions } from "./composables/usePromptActions";
import { useSceneComposer } from "./composables/useSceneComposer";
import { useSceneGraph } from "./composables/useSceneGraph";
import type { SceneSession } from "./sceneSession";

const injected = inject(appContextKey);
if (!injected) throw new Error("应用上下文不可用");
const app = injected;

const scene = useSceneComposer();
const graph = useSceneGraph(scene.state);
const toast = useToast();
watch(graph.order, (ids) => scene.setOrder(ids), { immediate: true, deep: true });
const { copyText } = usePromptActions(() => scene.prompt.value);
const busy = ref(false);
const error = ref("");

const activeId = ref<string | null>(null);
watch(
  scene.sortedCategories,
  (categories) => {
    if (!categories.some((item) => item.id === activeId.value)) {
      activeId.value = categories[0]?.id ?? null;
    }
  },
  { immediate: true },
);

const session: SceneSession = {
  scene,
  graph,
  activeId,
  openCategories() {
    app.open("scene-categories");
  },
  selectCategory(id) {
    activeId.value = id;
    app.open("scene-categories");
  },
};

const disposeSession = app.provide("scene-session.v1", () => session);
const disposePrompt = app.provide("scene-prompt.v1", () => scene.prompt.value);
onUnmounted(() => {
  disposeSession();
  disposePrompt();
});

const children = [
  { id: "scene-categories", name: "分类与具体值", icon: "▦", color: "bg-amber-100 text-amber-700" },
  { id: "scene-preview", name: "场景预览", icon: "◫", color: "bg-indigo-100 text-indigo-700" },
] as const;

function promptText(): string {
  return scene.prompt.value;
}

async function createResult(): Promise<void> {
  const text = promptText();
  if (!text.trim() || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const raw = await requestAppCapability(app, "scene-manager", "create-result.v1", text);
    const outcome = raw as { created?: unknown; reason?: unknown } | null;
    if (outcome?.created === true) {
      toast.success("已创建结果并联动到场景参数管理器");
    } else if (outcome?.reason === "no-scene") {
      error.value = "还没有可归属的场景。";
    } else {
      error.value = "未创建结果，可能已取消。";
    }
  } catch {
    error.value = "场景管理器能力不可用。";
  } finally {
    busy.value = false;
  }
}

async function viewResult(): Promise<void> {
  await useFunctionComponent({
    component: PromptResultDialog,
    props: { text: promptText(), readonly: true },
  });
}

function openSceneManager(): void {
  app.open("scene-manager", { prompt: promptText() });
}
</script>

<template>
  <div class="space-y-2 p-3">
    <p class="px-2 pb-0.5 text-xs leading-5 text-slate-500/90">打开工具，组合你的场景。</p>
    <button
      v-for="item in children"
      :key="item.id"
      type="button"
      class="flex w-full items-center gap-3 rounded-2xl bg-white/70 px-3 py-2 text-left text-[13px] font-medium text-slate-700 shadow-sm ring-1 ring-black/5 backdrop-blur transition hover:bg-white/90 active:scale-[0.99]"
      @click="app.open(item.id)"
    >
      <span class="grid h-8 w-8 place-items-center rounded-xl text-base" :class="item.color">{{
        item.icon
      }}</span>
      <span>{{ item.name }}</span>
      <span class="ml-auto text-slate-400">↗</span>
    </button>

    <div class="space-y-1.5 border-t border-white/70 pt-2">
      <button
        type="button"
        class="w-full rounded-2xl bg-white/75 px-3 py-1.5 text-[13px] font-medium text-slate-700 shadow-sm ring-1 ring-black/5 backdrop-blur transition hover:bg-white disabled:opacity-40"
        :disabled="!promptText().trim()"
        @click="copyText"
      >
        复制
      </button>
      <button
        type="button"
        class="w-full rounded-2xl bg-[#0a84ff] px-3 py-1.5 text-[13px] font-semibold text-white shadow-sm shadow-blue-500/20 transition hover:bg-[#0070e0] active:scale-[0.99] disabled:opacity-40"
        :disabled="!promptText().trim() || busy"
        @click="createResult"
      >
        {{ busy ? "创建中…" : "创建结果" }}
      </button>
      <button
        type="button"
        class="w-full rounded-2xl bg-white/75 px-3 py-1.5 text-[13px] font-medium text-slate-700 shadow-sm ring-1 ring-black/5 backdrop-blur transition hover:bg-white disabled:opacity-40"
        :disabled="!promptText().trim()"
        @click="viewResult"
      >
        查看完整提示词
      </button>
      <p v-if="error" class="px-1 text-[11px] text-rose-600">{{ error }}</p>
      <button
        v-if="error"
        type="button"
        class="w-full rounded-2xl px-3 py-1.5 text-[11px] font-medium text-[#0a84ff] hover:bg-white/60"
        @click="openSceneManager"
      >
        打开场景管理器
      </button>
    </div>
  </div>
</template>
