import type { ProjectSummary } from "@/types/workbench";

// Only projects currently in the archived state may be offered for batch
// deletion. A stale selection (project restored, deleted or reclassified)
// must never widen the set of projects that get removed.
export function archivedProjects(projects: readonly ProjectSummary[]): ProjectSummary[] {
  return projects.filter((project) => project.status === "archived");
}

export function deletableSelection(
  projects: readonly ProjectSummary[],
  selected: ReadonlySet<string>,
): string[] {
  const archived = new Set(archivedProjects(projects).map((project) => project.id));
  return [...selected].filter((id) => archived.has(id));
}
