import { useStorage } from "@vueuse/core";
import type { ArtifactView } from "../types/workbench";
import { type ViewerKind, viewerSource } from "./mediaViewer";

export interface MediaVisit {
  project: string;
  artifact: string;
  title: string;
  at: number;
}
const limit = 40;
const id = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const projectId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function visits(input: unknown): MediaVisit[] {
  if (!Array.isArray(input)) return [];
  const matches: MediaVisit[] = [];
  for (const item of input.slice(0, limit * 2)) {
    if (!item || typeof item !== "object") continue;
    const { project, artifact, title, at } = item as Partial<MediaVisit>;
    if (
      typeof project !== "string" ||
      project.length > 128 ||
      !projectId.test(project) ||
      typeof artifact !== "string" ||
      !id.test(artifact) ||
      typeof title !== "string" ||
      typeof at !== "number" ||
      !Number.isSafeInteger(at) ||
      at <= 0 ||
      at > 8.64e15
    )
      continue;
    matches.push({ project, artifact, title: title.trim().slice(0, 96) || "未命名文件", at });
  }
  const seen = new Set<string>();
  return matches
    .sort((a, b) => b.at - a.at)
    .filter((item) => {
      const key = `${item.project}/${item.artifact}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

export function addMediaVisit(
  history: MediaVisit[],
  kind: ViewerKind,
  artifact: ArtifactView,
  at: number,
) {
  const source = viewerSource(artifact);
  if (!source || source.kind !== kind) return history;
  return visits([
    { project: source.project, artifact: artifact.id, title: artifact.title, at },
    ...history,
  ]);
}

export function useMediaHistory(kind: ViewerKind) {
  const history = useStorage<MediaVisit[]>(`ranxin:v5:media-history:${kind}:1`, [], undefined, {
    writeDefaults: false,
    serializer: {
      read(value) {
        if (value.length > 32768) return [];
        try {
          return visits(JSON.parse(value));
        } catch {
          return [];
        }
      },
      write: (value) => JSON.stringify(visits(value)),
    },
  });
  function remember(artifact: ArtifactView) {
    history.value = addMediaVisit(history.value, kind, artifact, Date.now());
  }
  return { history, remember };
}
