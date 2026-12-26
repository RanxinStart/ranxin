import type { InjectionKey } from "vue";
import type { CreativeRemovalMode } from "@/api";
import type { ArtifactView } from "@/types/workbench";

export const requestStudioRemoval: InjectionKey<(artifact: ArtifactView) => void> =
  Symbol("studio-resource-removal");

export function studioRemovalMode(artifact?: ArtifactView | null): CreativeRemovalMode | null {
  if (!artifact || artifact.storage !== "saved" || artifact.fileState === "unavailable")
    return null;
  return artifact.fileState === "missing" ? "missing" : "recycle";
}
