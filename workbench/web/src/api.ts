import axios from "axios";
import type { ActivityDto, BaselineReportDto, UserTaskStatus } from "@/types/aiTasks";
import type { ProjectMap } from "@/types/map";

import type { RuleCatalog, RuleDocumentDetail } from "@/types/rules";
import type {
  ArtifactStatus,
  ProjectDetail,
  ProjectSummary,
  SnapshotDetail,
} from "@/types/workbench";

export const client = axios.create({ baseURL: "/api", timeout: 30000 });

export async function fetchActivity() {
  return (await client.get<ActivityDto>("/baselines/activity")).data;
}

const userTaskHeaders = { "x-ranxin-action": "user-task" };
export async function addUserQueueTask(task: {
  id: string;
  title: string;
  input: string;
  status?: UserTaskStatus;
  fromTaskId?: string;
}) {
  return (
    await client.post<{ id: string }>("/baselines/user-tasks", task, { headers: userTaskHeaders })
  ).data;
}

export async function updateUserQueueTask(
  id: string,
  patch: {
    title: string;
    input: string;
    expectedUpdatedAt: string;
    status?: UserTaskStatus;
  },
) {
  return (
    await client.put<{ id: string; status: UserTaskStatus; updatedAt: string }>(
      "/baselines/user-tasks/" + encodeURIComponent(id),
      patch,
      { headers: userTaskHeaders },
    )
  ).data;
}

export async function closeExpiredQueueTask(
  id: string,
  status: "done" | "cancelled",
  expectedUpdatedAt: string,
) {
  return (
    await client.post<{ id: string; status: "done" | "cancelled"; updatedAt: string }>(
      "/baselines/user-tasks/" + encodeURIComponent(id) + "/close-expired",
      { status, expectedUpdatedAt },
      { headers: userTaskHeaders },
    )
  ).data;
}

export async function confirmUserQueueTasks(ids: string[]) {
  return (
    await client.post<{ ids: string[] }>(
      "/baselines/user-tasks/confirm",
      { ids },
      { headers: userTaskHeaders },
    )
  ).data;
}

export async function fetchUserTaskInput(id: string, signal: AbortSignal) {
  return (
    await client.get<{ id: string; input: string }>(
      "/baselines/user-tasks/" + encodeURIComponent(id),
      { signal, headers: userTaskHeaders },
    )
  ).data;
}

export async function setUserTaskOrder(order: string[]) {
  return (
    await client.put<{ order: string[] }>(
      "/baselines/user-tasks/order",
      { order },
      { headers: userTaskHeaders },
    )
  ).data;
}

export async function fetchBaselines() {
  return (await client.get<{ name: string; time: number }[]>("/baselines")).data;
}

export async function compareBaselines(base: string, target: string) {
  return (
    await client.get<BaselineReportDto>("/baselines", {
      params: { base, target },
      timeout: 60000,
    })
  ).data;
}

export async function fetchMap(): Promise<ProjectMap> {
  return (await client.get<ProjectMap>("/project-map")).data;
}

export async function fetchProjects(signal?: AbortSignal): Promise<ProjectSummary[]> {
  const { data } = await client.get<{ projects: ProjectSummary[] }>("/projects", { signal });
  return data.projects;
}

export async function fetchProject(id: string): Promise<ProjectDetail> {
  const { data } = await client.get<{ project: ProjectDetail }>(
    `/projects/${encodeURIComponent(id)}`,
  );
  return data.project;
}

export async function fetchSnapshot(id: string, snapshotId: string): Promise<SnapshotDetail> {
  const { data } = await client.get<{ snapshot: SnapshotDetail }>(
    `/projects/${encodeURIComponent(id)}/snapshots/${encodeURIComponent(snapshotId)}`,
  );
  return data.snapshot;
}

export interface StatusChangeDto {
  id: string;
  from: ArtifactStatus;
  to: ArtifactStatus;
}

export async function setProjectStatus(
  id: string,
  status: ArtifactStatus,
): Promise<StatusChangeDto> {
  const { data } = await client.post<{ change: StatusChangeDto }>(
    `/projects/${encodeURIComponent(id)}/status`,
    { status },
  );
  return data.change;
}

export interface DeletedProjectDto {
  id: string;
  title: string;
}

export async function deleteArchivedProjects(ids: readonly string[]): Promise<DeletedProjectDto[]> {
  const { data } = await client.post<{ result: { deleted: DeletedProjectDto[] } }>(
    "/projects/archive/delete",
    { ids },
  );
  return data.result.deleted;
}

export async function fetchRuleCatalog(): Promise<RuleCatalog> {
  const { data } = await client.get<RuleCatalog>("/rules");
  return data;
}

export async function fetchRuleDocument(id: string, version?: string): Promise<RuleDocumentDetail> {
  const { data } = await client.get<RuleDocumentDetail>(`/rules/${encodeURIComponent(id)}`, {
    params: version ? { version } : undefined,
  });
  return data;
}

export async function createSnapshot(
  id: string,
  input: { title?: string; note?: string },
): Promise<SnapshotDetail> {
  const { data } = await client.post<{ snapshot: SnapshotDetail }>(
    `/projects/${encodeURIComponent(id)}/snapshots`,
    input,
  );
  return data.snapshot;
}

export async function revealArtifact(projectId: string, artifactId: string): Promise<void> {
  await client.post(
    `/projects/${encodeURIComponent(projectId)}/artifacts/${encodeURIComponent(artifactId)}/reveal`,
    {},
  );
}

export async function revealProjectDirectory(
  projectId: string,
  artifactIds: string[],
): Promise<void> {
  await client.post(`/projects/${encodeURIComponent(projectId)}/reveal-directory`, { artifactIds });
}

export async function fetchArtifactSource(url: string, signal: AbortSignal): Promise<string> {
  const limit = 512 * 1024;
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error("无法读取源码，请检查文件是否仍在工作台。");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let source = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return source + decoder.decode();
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("源码超过 512 KiB，可通过打开原文件查看完整内容。");
      source += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

interface ApiErrorBody {
  error?: string;
  details?: { issues?: unknown };
}

function apiErrorBody(error: unknown): ApiErrorBody | null {
  if (!axios.isAxiosError(error)) return null;
  const data: unknown = error.response?.data;
  if (typeof data !== "object" || data === null) return null;
  return data as ApiErrorBody;
}

export function errorMessage(error: unknown): string {
  const body = apiErrorBody(error);
  if (body?.error) return body.error;
  if (axios.isAxiosError(error)) {
    if (error.code === "ECONNABORTED") return "请求超时，请重试";
    if (!error.response) return "无法连接工作台服务，请确认服务已启动";
  }
  return error instanceof Error ? error.message : "请求失败";
}

export function errorIssues(error: unknown): string[] {
  const issues = apiErrorBody(error)?.details?.issues;
  if (!Array.isArray(issues)) return [];
  return issues.filter((issue): issue is string => typeof issue === "string");
}

export type CreativeRemovalMode = "recycle" | "missing";
export interface CreativeRemovalPreview {
  id: string;
  path: string;
  title: string;
  selected: boolean;
  historicalReferences?: string[];
  mode: CreativeRemovalMode;
  revision: string;
}

const removalHeaders = { "x-ranxin-action": "creative-resource-removal" };
function removalPath(project: string, artifact: string) {
  return (
    "/projects/" +
    encodeURIComponent(project) +
    "/artifacts/" +
    encodeURIComponent(artifact) +
    "/removal"
  );
}

export async function previewCreativeRemoval(
  project: string,
  artifact: string,
  mode: CreativeRemovalMode,
): Promise<CreativeRemovalPreview> {
  const { data } = await client.post<{ result: CreativeRemovalPreview }>(
    removalPath(project, artifact) + "/preview",
    { mode },
    { headers: removalHeaders },
  );
  return data.result;
}

export async function applyCreativeRemoval(project: string, plan: CreativeRemovalPreview) {
  await client.post(
    removalPath(project, plan.id),
    { mode: plan.mode, revision: plan.revision },
    { headers: removalHeaders },
  );
}
