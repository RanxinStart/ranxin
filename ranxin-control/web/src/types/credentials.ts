export interface RootKeyDto {
  id: number;
  key_prefix: string;
  client_name: string;
  is_revoked: boolean;
  created_at: string;
  last_used_at: string | null;
  last_used_ip: string | null;
}

export interface IssuedApiKeyDto {
  id: number;
  key_prefix: string;
  client_name: string;
  api_key: string;
}

export interface ApiKeyDto {
  policy_mode?: string;
  grants?: Array<{ resource: string; target: string; scopes: string[] }>;
  expires_at?: string | null;
  id: number;
  key_prefix: string;
  client_name: string;
  is_revoked: boolean;
  created_at: string;
  /** 最近一次 verify 成功时间（未使用过为 null） */
  last_used_at: string | null;
  /** 最近一次 verify 的来源 IP（尽力透传，可能为内网容器 IP） */
  last_used_ip: string | null;
}
