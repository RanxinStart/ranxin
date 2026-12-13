use serde::{Deserialize, Serialize};

/// 查询请求
#[derive(Debug, Deserialize)]
pub struct QueryRequest {
    pub sql: String,
    pub limit: Option<i32>,
}

/// 查询响应
#[derive(Debug, Serialize)]
pub struct QueryResponse {
    pub columns: Vec<String>,
    pub rows: Vec<serde_json::Value>,
    pub affected_rows: i64,
    pub elapsed_ms: u64,
}
