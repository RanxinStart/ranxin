<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { inject, watch } from "vue";
import { apiClient } from "@/composables/useApi";
import { appContextKey } from "@/desktop/types";
import ResultFormModal from "@/popup/scene-manager/ResultFormModal.vue";
import { createResultWithImages } from "@/popup/scene-manager/resultApi";
import type { PromptItem, ResultFormModalResult } from "@/popup/scene-manager/types";
import SceneManagerTool from "./SceneManagerTool.vue";

const injected = inject(appContextKey);
if (!injected) throw new Error("应用上下文不可用");
const app = injected;

function asPrompt(payload: unknown): string {
  if (typeof payload === "string") return payload.trim();
  if (payload && typeof payload === "object") {
    const prompt = (payload as { prompt?: unknown }).prompt;
    if (typeof prompt === "string") return prompt.trim();
  }
  throw new Error("需要提示词文本");
}

/** 创建结果：通过 fn-component-gen 把表单投到本应用窗口（viewId = appId），复用主应用注入上下文 */
async function createResult(
  payload: unknown,
): Promise<{ created: boolean; id?: string; reason?: string }> {
  const prompt = asPrompt(payload);
  if (!prompt) throw new Error("提示词不能为空");

  const scenes = (await apiClient.get("/prompt-items")) as PromptItem[];
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return { created: false, reason: "no-scene" };
  }

  let result: ResultFormModalResult | null;
  try {
    result = (await useFunctionComponent({
      component: ResultFormModal,
      props: { initialPrompt: prompt, scenes, initialSceneId: null, local: true },
      viewId: app.appId,
    })) as ResultFormModalResult | null;
  } catch {
    return { created: false, reason: "cancelled" };
  }
  if (!result?.parentId) return { created: false, reason: "cancelled" };

  try {
    const child = await createResultWithImages(result.parentId, result);
    return { created: true, id: child.id };
  } catch {
    return { created: false, reason: "failed" };
  }
}

const dispose = app.provide("create-result.v1", createResult);
void dispose;

watch(
  () => app.params,
  (params) => {
    if (params === undefined) return;
    void createResult(params).catch(() => undefined);
  },
  { immediate: true },
);
</script>

<template>
  <div class="min-h-full p-4 pb-20 sm:p-6 sm:pb-20">
    <SceneManagerTool :inline-actions="true" />
  </div>
</template>
