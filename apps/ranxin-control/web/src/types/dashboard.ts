export interface DashboardStatsDto {
  total_projects: number;
  online_projects: number;
  offline_projects: number;
  registered_projects: number;
  deprecated_projects: number;
  pending_config_changes: number;
  total_config_versions: number;
  recent_audit_logs: number;
}
