use serde::{Deserialize, Serialize};

/// 导出任务创建请求
#[derive(Debug, Deserialize)]
pub struct CreateExportRequest {
    pub task_name: String,
    pub asset_id: i32,
    pub export_kind: String,    // csv / xlsx / sql
    pub source: ExportSource,
}

/// 导出数据源
#[derive(Debug, Deserialize)]
#[serde(tag = "type")]
pub enum ExportSource {
    /// 导出整张表
    #[serde(rename = "table")]
    Table { name: String },
    /// 导出整个数据库（所有表的结构 + 数据，用于整库备份）
    #[serde(rename = "database")]
    Database,
    /// 导出自定义查询结果
    #[serde(rename = "query")]
    Query { sql: String },
}

/// 导出任务响应
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct ExportJobResponse {
    pub id: i64,
    pub task_name: String,
    pub operator: String,
    pub target_project: String,
    pub target_db: String,
    pub export_kind: String,
    pub status: String,
    pub file_path: Option<String>,
    pub file_size: i64,
    pub error_log: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub completed_at: Option<chrono::DateTime<chrono::Utc>>,
}
