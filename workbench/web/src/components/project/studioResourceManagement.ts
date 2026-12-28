import type { InjectionKey } from "vue";
import type { CreativeRemovalMode } from "@/api";
import type { ArtifactView } from "@/types/workbench";
import { assetsInBranch, type StudioNode } from "./creativeProjectModel";
import { availableFile } from "./projectResources";

export type StudioLocation = { artifactId: string } | { artifactIds: string[] };

export const requestStudioLocation: InjectionKey<(location: StudioLocation) => void> = Symbol(
  "studio-resource-location",
);

export function studioFolderLocation(node: StudioNode): { artifactIds: string[] } | undefined {
  if (node.asset) return undefined;
  if (node.kind === "project") return { artifactIds: [] };
  const artifactIds = assetsInBranch(node)
    .filter(({ artifact }) => availableFile(artifact))
    .map(({ artifact }) => artifact.id);
  return artifactIds.length ? { artifactIds } : undefined;
}

export const requestStudioRemoval: InjectionKey<(artifact: ArtifactView) => void> =
  Symbol("studio-resource-removal");

export function studioRemovalMode(artifact?: ArtifactView | null): CreativeRemovalMode | null {
  if (!artifact || artifact.storage !== "saved" || artifact.fileState === "unavailable")
    return null;
  return artifact.fileState === "missing" ? "missing" : "recycle";
}
