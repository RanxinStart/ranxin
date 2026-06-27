use chrono::{DateTime, Utc};
use serde::Serialize;
use sqlx::FromRow;

/// Gateway 配置版本实体
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct ConfigVersion {
    pub id: i32,
    pub project_id: Option<i32>,
    pub version_hash: String,
    pub content: String,
    pub applied_at: Option<DateTime<Utc>>,
    pub applied_by: Option<String>,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
}

/// 配置生成结果
#[derive(Debug, Clone, Serialize)]
pub struct ConfigPreview {
    pub content: String,
    pub version_hash: String,
    pub changed: bool,
}
