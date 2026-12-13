use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// 项目生命周期状态
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum ProjectStatus {
    Draft,
    Registered,
    Online,
    Offline,
    Deprecated,
}

impl Default for ProjectStatus {
    fn default() -> Self {
        ProjectStatus::Registered
    }
}

/// Project 数据库实体
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct Project {
    pub id: i32,
    pub name: String,
    pub display_name: String,
    pub domain: String,
    pub extra_domains: serde_json::Value,
    pub entry_service: String,
    pub entry_port: i32,
    pub health_path: String,
    pub dependencies: serde_json::Value,
    pub status: ProjectStatus,
    pub compose_file_path: String,
    pub description: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// 项目注册/更新请求体
#[derive(Debug, Clone, Deserialize)]
pub struct ProjectRequest {
    pub name: String,
    pub display_name: String,
    pub domain: String,
    #[serde(default)]
    pub extra_domains: Vec<String>,
    pub entry_service: String,
    #[serde(default = "default_entry_port")]
    pub entry_port: i32,
    #[serde(default = "default_health_path")]
    pub health_path: String,
    #[serde(default)]
    pub dependencies: Vec<String>,
    pub compose_file_path: String,
    pub description: Option<String>,
    #[serde(default)]
    pub status: ProjectStatus,
}

fn default_entry_port() -> i32 {
    80
}

fn default_health_path() -> String {
    "/api/health".to_string()
}
