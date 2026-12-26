import type { Entry } from "@shared/registry";
import { managementRequest } from "@/components/services/api";
import { renderPrompt } from "@/lib/promptTemplates";

export type ProjectAction = "edit" | "state" | "todo" | "start";
export function projectInstruction(action: ProjectAction, entry: Entry, root: string) {
  if (action === "start") return renderPrompt("start-project", { 项目名称: entry.name });
  const key =
    action === "edit"
      ? "project-edit"
      : action === "todo"
        ? "project-todo"
        : entry.state === "archived"
          ? "project-restore"
          : "project-archive";
  return managementRequest(renderPrompt(key, { 项目目录: JSON.stringify(entry.dir) }), root);
}
