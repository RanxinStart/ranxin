import type { Ref } from "vue";
import type { useSceneComposer } from "@/tools/PromptComposer/composables/useSceneComposer";
import type { useSceneGraph } from "@/tools/PromptComposer/composables/useSceneGraph";

export interface SceneSession {
  scene: ReturnType<typeof useSceneComposer>;
  graph: ReturnType<typeof useSceneGraph>;
  activeId: Ref<string | null>;
  selectCategory(id: string): void;
  openCategories(): void;
}
