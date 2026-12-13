use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// 登录日志实体
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct LoginLog {
    pub id: i64,
    pub user_id: Option<i32>,
    pub username: String,
    pub ip: String,
    pub user_agent: Option<String>,
    pub success: bool,
    pub failure_reason: Option<String>,
    pub created_at: DateTime<Utc>,
}

/// 登录日志列表查询参数
#[derive(Debug, Deserialize, Default)]
pub struct LoginLogQuery {
    /// 页码（从 1 开始）
    #[serde(default = "default_page")]
    pub page: i64,
    /// 每页大小
    #[serde(default = "default_size")]
    pub size: i64,
    /// 按用户 ID 过滤
    pub user_id: Option<i32>,
    /// 按成功/失败过滤
    pub success: Option<bool>,
}

/// 登录日志列表响应（含分页元信息）
#[derive(Debug, Serialize)]
pub struct LoginLogListResponse {
    pub items: Vec<LoginLog>,
    pub total: i64,
    pub page: i64,
    pub size: i64,
}

fn default_page() -> i64 {
    1
}

fn default_size() -> i64 {
    20
}
