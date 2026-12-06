import { useFunctionComponent } from "@stardev/fn-component-gen";
import { ref } from "vue";
import { useRouter } from "vue-router";
import { apiClient } from "@/composables/useApi";
import { useToast } from "@/composables/useToast";
import ResultFormModal from "@/popup/scene-manager/ResultFormModal.vue";
import { createResultWithImages } from "@/popup/scene-manager/resultApi";
import type { PromptItem, ResultFormModalResult } from "@/popup/scene-manager/types";

/** 复用的 scene-manager 写入链路：预填提示词 → 选场景 → 既有 createResultWithImages */
export function useCreateResult() {
  const toast = useToast();
  const router = useRouter();
  const needsScene = ref(false);

  async function openCreateResult(text: string): Promise<void> {
    if (!text.trim()) {
      toast.error("请先生成提示词");
      return;
    }

    let scenes: PromptItem[];
    try {
      scenes = (await apiClient.get("/prompt-items")) as PromptItem[];
    } catch {
      toast.error("获取场景列表失败，请稍后重试");
      return;
    }

    if (!Array.isArray(scenes) || scenes.length === 0) {
      needsScene.value = true;
      toast.error("还没有可归属的场景，请先到场景参数管理器新建");
      return;
    }
    needsScene.value = false;

    const result = (await useFunctionComponent({
      component: ResultFormModal,
      props: { initialPrompt: text, scenes, initialSceneId: null },
    })) as ResultFormModalResult | null;

    if (!result?.parentId) return;

    try {
      await createResultWithImages(result.parentId, result);
      toast.success("已创建结果并联动到场景参数管理器");
    } catch {
      toast.error("创建失败，请重试");
    }
  }

  function goSceneManager(): void {
    needsScene.value = false;
    void router.push("/tool/scene-manager");
  }

  return { openCreateResult, needsScene, goSceneManager };
}
