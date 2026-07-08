use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// 生命周期动作类型
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum LifecycleAction {
    Start,
    Stop,
    Restart,
    HealthCheck,
    Build,
}

/// 生命周期事件执行状态
#[derive(Debug, Clone, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "lowercase")]
#[serde(rename_all = "lowercase")]
pub enum LifecycleStatus {
    Pending,
    Success,
    Failed,
}

impl LifecycleStatus {
    pub fn is_success(&self) -> bool {
        matches!(self, LifecycleStatus::Success)
    }
}

/// 生命周期事件实体
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct LifecycleEvent {
    pub id: i32,
    pub project_id: i32,
    pub action: LifecycleAction,
    pub status: LifecycleStatus,
    pub output: Option<String>,
    pub triggered_by: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
