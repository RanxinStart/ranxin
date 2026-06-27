use serde::{Deserialize, Serialize};

/// 表数据查询参数
#[derive(Debug, Deserialize)]
pub struct TableDataQuery {
    pub page: Option<i32>,
    pub page_size: Option<i32>,
    pub order_by: Option<String>,
    pub order_dir: Option<String>,
}

/// 资产登记请求
#[derive(Debug, Deserialize)]
pub struct CreateAssetRequest {
    pub project_name: String,
    pub db_host: String,
    pub db_port: i32,
    pub db_schema: String,
    pub db_user: String,
    pub db_password: String,   // 明文传入，service 层加密存储
    pub db_kind: Option<String>,
    pub description: Option<String>,
}

/// 资产更新请求
#[derive(Debug, Deserialize)]
pub struct UpdateAssetRequest {
    pub project_name: Option<String>,
    pub db_host: Option<String>,
    pub db_port: Option<i32>,
    pub db_schema: Option<String>,
    pub db_user: Option<String>,
    pub db_password: Option<String>,   // 可选更新
    pub description: Option<String>,
}

/// 资产响应（不含密码）
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct AssetResponse {
    pub id: i32,
    pub project_name: String,
    pub db_host: String,
    pub db_port: i32,
    pub db_schema: String,
    pub db_user: String,
    pub db_kind: String,
    pub description: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

/// 表信息
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct TableInfo {
    pub name: String,
    pub comment: Option<String>,
    pub row_count: Option<i64>,
}

/// 字段信息
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct ColumnInfo {
    pub name: String,
    pub data_type: String,
    pub is_nullable: bool,
    pub default: Option<String>,
    pub comment: Option<String>,
}

/// 表数据分页响应
#[derive(Debug, Serialize)]
pub struct TableDataResponse {
    pub columns: Vec<String>,
    pub rows: Vec<serde_json::Value>,
    pub total: i64,
    pub page: i32,
    pub page_size: i32,
}
