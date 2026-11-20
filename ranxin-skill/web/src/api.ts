import axios from "axios";
import type { ReleaseDto, RevisionDto, TagDto, UserDto } from "@/types/skill";

const client = axios.create({ baseURL: "/api", timeout: 75_000 });
const encode = encodeURIComponent;

export const currentUser = async () => (await client.get<UserDto>("/auth/me")).data;
export const login = async (username: string, password: string) =>
  (await client.post<UserDto>("/auth/login", { username, password })).data;
export const logout = async () => client.post("/auth/logout");
export const listTags = async () => (await client.get<TagDto[]>("/skills/catalog/tags")).data;
export const listSkills = async (q: string, tags: string[]) =>
  (await client.get<ReleaseDto[]>("/skills", { params: { q, tags: tags.join(",") } })).data;
export const history = async (name: string) =>
  (await client.get<ReleaseDto[]>(`/skills/${encode(name)}/versions`)).data;
export const listRevisions = async () =>
  (await client.get<RevisionDto[]>("/skills/revisions")).data;
export const upload = async (version: string, file: File | FormData, tags: string[]) =>
  (
    await client.post<RevisionDto>(`/skills/drafts/${encode(version)}`, file, {
      params: { tags: tags.join(",") },
      headers: file instanceof File ? { "Content-Type": "application/octet-stream" } : {},
    })
  ).data;
export const review = async (id: string) => client.post(`/skills/revisions/${encode(id)}/review`);
export const publish = async (draft: RevisionDto) =>
  client.post(`/skills/revisions/${encode(draft.id)}/publish`, { sha256: draft.sha256 });
export const activate = async (release: ReleaseDto) =>
  client.post(`/skills/${encode(release.name)}/versions/${encode(release.version)}/activate`);
export const draftDownloadUrl = (id: string) => `/api/skills/revisions/${encode(id)}/download`;
export const releaseDownloadUrl = (release: ReleaseDto) =>
  `/api/skills/${encode(release.name)}/versions/${encode(release.version)}/download`;

export function message(error: unknown) {
  if (axios.isAxiosError<{ error?: string }>(error)) {
    if (error.response?.status === 401) return "登录已失效或账号密码错误。";
    return error.response?.data?.error || error.message;
  }
  return error instanceof Error ? error.message : "操作失败";
}

export const unauthorized = (error: unknown) =>
  axios.isAxiosError(error) && error.response?.status === 401;
