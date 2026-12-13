export interface ConfigVersionDetailDto {
  id: number;
  project_id: number | null;
  version_hash: string;
  content: string;
  applied_at: string | null;
  applied_by: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ConfigVersionDto {
  id: number;
  version_hash: string;
  applied_at: string | null;
  applied_by: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ConfigPreviewDto {
  content: string;
  version_hash: string;
  changed: boolean;
}
