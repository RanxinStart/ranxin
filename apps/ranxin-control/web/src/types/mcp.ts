export interface McpServiceDto {
  id: number;
  project_id: number;
  project_name: string;
  name: string;
  server_name: string;
  endpoint: string;
  target: string;
  resource: string;
  enabled: boolean;
  description: string | null;
  protocol_status: "unknown" | "ok" | "error";
  authorization_status: "unknown" | "ok" | "error";
  sync_status: "never" | "ok" | "error" | "stale";
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
  tool_count: number;
  sync_key_id: number | null;
  sync_interval_seconds: number;
  protocol_version: string | null;
  sync_error: string | null;
}
export interface McpServiceRequestDto {
  project_id: number;
  name: string;
  server_name: string;
  endpoint: string;
  target: string;
  resource: string;
  enabled: boolean;
  description: string | null;
}
export interface McpToolDto {
  id: number;
  service_id: number;
  service_name: string;
  server_name: string;
  service_enabled: boolean;
  snapshot_stale: boolean;
  name: string;
  title: string | null;
  description: string | null;
  input_schema: Record<string, unknown>;
  output_schema: unknown;
  annotations: Record<string, unknown>;
  required_scopes: string[];
  enabled: boolean;
  synced_at: string;
}
export interface McpConnectionTargetDto {
  value: string;
  label: string;
  desc: string;
  endpoint: string;
  target: string;
  resource: string;
  server_name: string;
  registered: boolean;
}

export interface McpCallDto {
  id: string;
  tool_name: string;
  subject_name: string;
  client_id: string;
  authorization_status: string;
  execution_status: string;
  duration_ms: number;
  error_code: string | null;
  created_at: string;
}

export interface McpJobDto {
  id: string;
  service_id: number;
  status: string;
  attempts: number;
  error_code: string | null;
  created_at: string;
}

export interface McpProfileDto {
  id: number;
  slug: string;
  name: string;
  description: string;
  enabled: boolean;
  tool_ids: number[];
  endpoint: string;
}
