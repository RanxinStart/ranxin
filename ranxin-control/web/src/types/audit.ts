export interface AuditLogDto {
  id: number;
  action: string;
  target_type: string;
  target_id: string;
  before_state: unknown;
  after_state: unknown;
  operator: string | null;
  ip_address: string | null;
  success: boolean;
  error_message: string | null;
  created_at: string;
}
