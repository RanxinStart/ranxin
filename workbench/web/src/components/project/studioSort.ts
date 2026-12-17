import type { ProjectSummary } from "@/types/workbench";

type StudioTime = "updatedAt" | "createdAt";
type StudioRecord = Pick<ProjectSummary, "id" | StudioTime>;

// 只信任项目清单中的相应时间，不把缺失的时间猜成另一个时间或本机文件时间。
export function orderStudioProjects<T extends StudioRecord>(
  projects: readonly T[],
  field: StudioTime = "updatedAt",
): T[] {
  return projects
    .map((project) => ({ project, time: Date.parse(project[field]) }))
    .sort((a, b) => {
      const aTime = Number.isFinite(a.time) ? a.time : Number.NEGATIVE_INFINITY;
      const bTime = Number.isFinite(b.time) ? b.time : Number.NEGATIVE_INFINITY;
      if (aTime !== bTime) return bTime - aTime;
      return a.project.id.localeCompare(b.project.id, "en");
    })
    .map(({ project }) => project);
}
