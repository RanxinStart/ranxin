import axios from "axios";
import type { ProjectDetail, ProjectSummary, SnapshotDetail } from "@/types/workbench";

const client = axios.create({ baseURL: "/api", timeout: 30000 });

export async function fetchProjects(): Promise<ProjectSummary[]> {
  const { data } = await client.get<{ projects: ProjectSummary[] }>("/projects");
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
