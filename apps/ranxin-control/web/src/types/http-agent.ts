export interface HttpAgentOperationDto {
  id: string;
  path: string;
  summary: string;
  description: string;
  access: "read" | "write" | "unknown";
  request_body: unknown;
  parameters: unknown;
  responses: unknown;
}

export interface HttpAgentServiceDto {
  id: string;
  name: string;
  openapi_url: string;
  namespace: string;
  checked_at: string;
  synced_at: string | null;
  error: string | null;
  version: string | null;
  operations: HttpAgentOperationDto[];
  schemas: Record<string, unknown> | null;
}
