use serde::{Deserialize, Serialize};

/// 审计日志查询参数
#[derive(Debug, Deserialize)]
pub struct AuditQuery {
    pub operator: Option<String>,
    pub target_project: Option<String>,
    pub target_db: Option<String>,
    pub risk_level: Option<String>,
    pub limit: Option<i64>,
}

/// 审计日志响应
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct AuditLogResponse {
    pub id: i64,
    pub operator: String,
    pub ip_address: String,
    pub target_project: String,
    pub target_db: String,
    pub action: String,
    pub executed_sql: String,
    pub affected_rows: i64,
    pub risk_level: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}
