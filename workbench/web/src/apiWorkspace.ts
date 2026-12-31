import type { FileHistory } from "@shared/git-file-history";
import type { GitPushResult, GitPushState } from "@shared/git-push";
import { client } from "@/api";
export interface Delta {
  added: string[];
  removed: string[];
  limits: string[];
}
export const architectureDelta = async (base: string, head: string) =>
  (await client.get<Delta>("/insights/compare", { params: { base, head }, timeout: 90000 })).data;
export interface Change {
  path: string;
  oldPath?: string;
  status: string;
  added?: number;
  removed?: number;
  binary?: boolean;
}
export interface History {
  files: Change[];
  commits: { id: string; date: string; title: string }[];
  branches: string[];
  graph: string;
  revisions: string[];
  local: boolean;
}
export interface Selection {
  project?: string;
  base?: string;
  head?: string;
}
export interface Job {
  id: string;
  dir: string;
  action: string;
  at: string;
  state: string;
  done: number;
  total: number;
  logs: string[];
}
export interface Queue {
  jobs: Job[];
  options: { dir: string; name: string; actions: string[] }[];
  ports: { port: number; busy: boolean }[];
  services: {
    dir: string;
    port: number;
    busy: boolean;
    state: "starting" | "running" | "stopping" | "missing" | "failed" | "occupied" | "idle";
  }[];
}
export const historyOf = async (params: Selection) =>
  (await client.get<History>("/git", { params })).data;
export const patchOf = async (params: Selection, file: string) =>
  (
    await client.get<{ lines: string[]; truncated: boolean }>("/git", {
      params: { ...params, file },
    })
  ).data;
export const fileHistoryOf = async (path: string, ref: string, signal: AbortSignal) =>
  (await client.get<FileHistory>("/git/file-history", { params: { path, ref }, signal })).data;
export const fileCommitPatch = async (path: string, ref: string, commit: string) =>
  (
    await client.get<{ lines: string[]; truncated: boolean }>("/git/file-history", {
      params: { path, ref, commit },
    })
  ).data;

export const gitPushState = async () => (await client.get<GitPushState>("/git/push")).data;
export const pushGit = async (revision: string, remote: string | null) =>
  (
    await client.post<{ results: GitPushResult[] }>(
      "/git/push",
      { revision, remote },
      {
        headers: { "x-ranxin-action": "git-push" },
        timeout: 0,
      },
    )
  ).data;

export const jobs = async () => (await client.get<Queue>("/jobs")).data;
export const runJob = async (dir: string, action: string) =>
  (await client.post<Job>("/jobs", { dir, action }, { headers: { "x-ranxin-action": "run" } }))
    .data;
