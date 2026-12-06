import { useClipboard } from "@vueuse/core";
import { useToast } from "@/composables/useToast";
import { useCreateResult } from "./useCreateResult";

/** 两个 tab 共用的复制 / 创建结果动作 */
export function usePromptActions(getText: () => string) {
  const toast = useToast();
  const { copy } = useClipboard({ legacy: true });
  const { openCreateResult, needsScene, goSceneManager } = useCreateResult();

  async function copyText(): Promise<void> {
    const text = getText();
    if (!text.trim()) {
      toast.error("请先生成提示词");
      return;
    }
    try {
      await copy(text);
      toast.success(`已复制 ${text.length} 字`);
    } catch {
      toast.error("复制失败，请手动选中结果文本");
    }
  }

  function createResult(): void {
    void openCreateResult(getText());
  }

  return { copyText, createResult, needsScene, goSceneManager };
}
