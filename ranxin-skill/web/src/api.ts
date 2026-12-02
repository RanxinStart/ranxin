import axios from "axios";
import type {
  ArchivedSkillDto,
  DestinationDto,
  FolderDto,
  ImportItemDto,
  ReleaseDto,
  RevisionDto,
  TagDto,
  UserDto,
} from "@/types/skill";

const client = axios.create({ baseURL: "/api", timeout: 75_000 });
const encode = encodeURIComponent;

export const currentUser = async () => (await client.get<UserDto>("/auth/me")).data;
export const login = async (username: string, password: string) =>
  (await client.post<UserDto>("/auth/login", { username, password })).data;
export const logout = async () => client.post("/auth/logout");
export const updateFolderDescription = (id: string, description: string) =>
  client.put<FolderDto>(`/skills/catalog/folders/${encode(id)}/description`, { description });
export const updateSkillTags = (name: string, tags: string[]) =>
  client.put<string[]>(`/skills/${encode(name)}/tags`, tags);
export const skillDocument = async (name: string, version: string, signal: AbortSignal) =>
  (
    await client.get<{ version: string; document: string; resources: string[] }>(
      `/skills/${encode(name)}/versions/${encode(version)}/document`,
      { signal },
    )
  ).data;
export const listTags = async () => (await client.get<TagDto[]>("/skills/catalog/tags")).data;
export const listArchived = async (folderId: string) =>
  (
    await client.get<ArchivedSkillDto[]>("/skills/catalog/archived", {
      params: { folder_id: folderId },
    })
  ).data;
export const archiveSkill = (name: string) => client.put(`/skills/${encode(name)}/archive`);
export const restoreSkill = (name: string) => client.delete(`/skills/${encode(name)}/archive`);
export const listFolders = async () =>
  (await client.get<FolderDto[]>("/skills/catalog/folders")).data;
export const exportFolder = async (id: string) =>
  (await client.get<Blob>(`/skills/catalog/folders/${encode(id)}/bundle`, { responseType: "blob" }))
    .data;
export const importFolder = async (id: string, file: File, fallbackTags: string[]) =>
  (
    await client.post<ImportItemDto[]>(`/skills/catalog/folders/${encode(id)}/bundle`, file, {
      headers: { "Content-Type": "application/octet-stream" },
      params: { fallback_tags: fallbackTags.join(",") },
    })
  ).data;
export const listSkills = async (q: string, tags: string[], folderId: string) =>
  (
    await client.get<ReleaseDto[]>("/skills", {
      params: { q, tags: tags.join(","), folder_id: folderId },
    })
  ).data;
export const history = async (name: string) =>
  (await client.get<ReleaseDto[]>(`/skills/${encode(name)}/versions`)).data;
export const getAutoPublish = async () =>
  (await client.get<{ auto_publish: boolean }>("/skills/settings/auto-publish")).data;
export const updateAutoPublish = async (enabled: boolean) =>
  (
    await client.put<{ auto_publish: boolean }>("/skills/settings/auto-publish", {
      auto_publish: enabled,
    })
  ).data;
export const listRevisions = async (folderId: string) =>
  (await client.get<RevisionDto[]>("/skills/revisions", { params: { folder_id: folderId } })).data;
export const upload = async (
  version: string,
  file: File | FormData,
  tags: string[],
  destination: DestinationDto,
) =>
  (
    await client.post<RevisionDto & { folder_id: string; published: boolean }>(
      `/skills/drafts/${encode(version)}`,
      file,
      {
        params: { tags: tags.join(","), ...destination },
        headers: file instanceof File ? { "Content-Type": "application/octet-stream" } : {},
      },
    )
  ).data;
export const publish = async (draft: RevisionDto) =>
  client.post(`/skills/revisions/${encode(draft.id)}/publish`, { sha256: draft.sha256 });
export const deleteDraft = async (id: string) => client.delete(`/skills/revisions/${encode(id)}`);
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
