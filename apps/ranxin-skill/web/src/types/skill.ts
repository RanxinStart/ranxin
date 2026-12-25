export interface UserDto {
  user_id: number;
  sub: string;
  role: "viewer" | "admin" | "super_admin";
}

export interface FolderDto {
  description: string;
  id: string;
  name: string;
}
export interface DestinationDto {
  folder_id?: string;
  create_folder?: string;
  folder_description?: string;
}
export interface ImportItemDto {
  name: string;
  version: string;
  draft_id: string | null;
  published: boolean;
  error: string | null;
}
export interface ReleaseDto {
  folder_id: string;
  name: string;
  version: string;
  description: string;
  tags: string[];
  sha256: string;
  published_at: string;
  active: boolean;
}

export interface RevisionDto {
  id: string;
  name: string;
  version: string;
  description: string;
  tags: string[];
  sha256: string;
  created_at: string;
}
export interface TagDto {
  id: string;
  label: string;
}
export type ArchivedSkillDto = {
  name: string;
  active_version: string | null;
  archived_at: string;
};

export type SkillTab = "catalog" | "drafts" | "archived";
export type CatalogLayout = "grid" | "list";
