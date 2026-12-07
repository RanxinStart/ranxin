import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, type Ref, ref } from "vue";
import ValueContentDialog from "@/popup/prompt-composer/ValueContentDialog.vue";
import type { SceneSession } from "../sceneSession";
import type { GraphNodeView } from "../types";

/** 预览节点的右键菜单状态与动作 */
export function useNodeContextMenu(
  session: SceneSession,
  nodeMap: Ref<Map<string, GraphNodeView>>,
  toast: { success: (message: string) => void },
) {
  const contextMenu = ref<{ x: number; y: number; id: string } | null>(null);
  const contextNode = computed(() =>
    contextMenu.value ? nodeMap.value.get(contextMenu.value.id) : undefined,
  );

  function openContext(event: MouseEvent, node: GraphNodeView): void {
    contextMenu.value = { x: event.clientX, y: event.clientY, id: node.id };
  }

  async function viewContext(): Promise<void> {
    const node = contextNode.value;
    contextMenu.value = null;
    if (!node) return;
    await useFunctionComponent({
      component: ValueContentDialog,
      props: { name: node.valueName, content: node.content, readonly: true },
    });
  }

  function clearContext(): void {
    if (!contextMenu.value) return;
    const id = contextMenu.value.id;
    contextMenu.value = null;
    session.scene.removeInstance(id);
    toast.success(`已移除「${nodeMap.value.get(id)?.valueName ?? "节点"}」`);
  }

  return { contextMenu, contextNode, openContext, viewContext, clearContext };
}
