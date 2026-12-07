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
    const name = node.kind === "effect" ? node.effectName : node.valueName;
    const content = node.kind === "effect" ? node.effectDescription : node.content;
    await useFunctionComponent({
      component: ValueContentDialog,
      props: { name, content, readonly: true },
    });
  }

  function clearContext(): void {
    if (!contextMenu.value) return;
    const id = contextMenu.value.id;
    contextMenu.value = null;
    const node = nodeMap.value.get(id);
    if (node?.kind === "effect") session.graph.removeEffect(id);
    else session.scene.removeInstance(id);
    const label = node ? (node.kind === "effect" ? node.effectName : node.valueName) : "节点";
    toast.success(`已移除「${label}」`);
  }

  return { contextMenu, contextNode, openContext, viewContext, clearContext };
}
