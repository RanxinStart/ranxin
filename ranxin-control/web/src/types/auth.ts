export interface LoginLogPageDto {
  items: LoginLogDto[];
  total: number;
  page: number;
  size: number;
}

export interface LoginLogDto {
  id: number;
  user_id: number | null;
  username: string | null;
  ip: string | null;
  user_agent: string | null;
  success: boolean;
  failure_reason: string | null;
  created_at: string;
}

export interface CurrentUserDto {
  user_id: number;
  username: string;
  role: string;
}

export interface UserDto {
  id: number;
  username: string;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}
