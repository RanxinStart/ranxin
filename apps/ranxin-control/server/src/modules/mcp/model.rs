use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct McpService {
    pub id: i64,
    pub project_id: i32,
    pub project_name: String,
    pub name: String,
    pub server_name: String,
    pub endpoint: String,
    pub target: String,
    pub resource: String,
    pub enabled: bool,
    pub description: Option<String>,
    pub protocol_status: String,
    pub authorization_status: String,
    pub sync_status: String,
    pub last_synced_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub tool_count: i64,
    pub sync_key_id: Option<i64>,
    pub sync_interval_seconds: i32,
    pub protocol_version: Option<String>,
    pub sync_error: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ServiceRequest {
    pub project_id: i32,
    pub name: String,
    pub server_name: String,
    pub endpoint: String,
    #[serde(default)]
    pub target: String,
    pub resource: String,
    #[serde(default = "default_enabled")]
    pub enabled: bool,
    pub description: Option<String>,
}
fn default_enabled() -> bool {
    true
}

#[derive(Debug, Serialize, FromRow)]
pub struct McpTool {
    pub id: i64,
    pub service_id: i64,
    pub service_name: String,
    pub server_name: String,
    pub service_enabled: bool,
    pub snapshot_stale: bool,
    pub name: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub input_schema: Value,
    pub output_schema: Option<Value>,
    pub annotations: Value,
    pub required_scopes: Vec<String>,
    pub enabled: bool,
    pub synced_at: DateTime<Utc>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ToolQuery {
    pub service_id: Option<i64>,
}

/// OAuth-derived legacy targets remain usable before their explicit registration.
/// They describe connection configuration, never health or deployment status.
#[derive(Debug, Clone, Serialize)]
pub struct ConnectionTarget {
    pub value: String,
    pub label: String,
    pub desc: String,
    pub endpoint: String,
    pub target: String,
    pub resource: String,
    pub server_name: String,
    pub registered: bool,
}
