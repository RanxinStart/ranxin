use serde::Serialize;

/// 仪表盘聚合数据
#[derive(Debug, Clone, Serialize)]
pub struct DashboardStats {
    pub total_projects: i64,
    pub online_projects: i64,
    pub offline_projects: i64,
    pub registered_projects: i64,
    pub deprecated_projects: i64,
    pub pending_config_changes: i64,
    pub total_config_versions: i64,
    pub recent_audit_logs: i64,
}
