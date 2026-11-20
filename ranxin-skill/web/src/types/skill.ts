export interface UserDto {
  user_id: number;
  sub: string;
  role: "viewer" | "admin" | "super_admin";
}

export interface ReleaseDto {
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
  review: string | null;
  created_at: string;
}
export interface TagDto {
  id: string;
  label: string;
}
