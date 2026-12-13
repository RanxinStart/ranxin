use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use uuid::Uuid;

pub fn nullable_metadata<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<Map<String, Value>, D::Error> {
    Ok(Option::<Map<String, Value>>::deserialize(deserializer)?.unwrap_or_default())
}

pub fn default_project() -> String {
    "default".to_owned()
}
pub fn default_limit() -> i64 {
    50
}
pub fn search_limit() -> i64 {
    5
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateMemory {
    #[serde(default)]
    pub content: String,
    #[serde(default = "default_project")]
    pub project_name: String,
    #[serde(default)]
    pub client_name: String,
    #[serde(default, deserialize_with = "nullable_metadata")]
    pub metadata: Map<String, Value>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateDecision {
    #[serde(default)]
    pub decision: String,
    #[serde(default)]
    pub rationale: String,
    #[serde(default)]
    pub alternatives: String,
    #[serde(default = "default_project")]
    pub project_name: String,
    #[serde(default)]
    pub client_name: String,
    #[serde(default, deserialize_with = "nullable_metadata")]
    pub metadata: Map<String, Value>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct MemoryFilter {
    pub project_name: Option<String>,
    pub kinds: Option<String>,
    pub client_name: Option<String>,
    pub source: Option<String>,
    pub api_key_label: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    #[serde(default = "default_limit")]
    pub limit: i64,
    #[serde(default)]
    pub offset: i64,
    #[serde(flatten)]
    pub filter: MemoryFilter,
}

#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    pub q: String,
    #[serde(default = "search_limit")]
    pub limit: i64,
    #[serde(flatten)]
    pub filter: MemoryFilter,
}

#[derive(Debug, Deserialize)]
pub struct ProjectQuery {
    #[serde(default = "default_project")]
    pub project_name: String,
}

#[derive(Debug, Deserialize)]
pub struct FeedbackRequest {
    pub rating: i32,
}

#[derive(Clone, Debug, Serialize, sqlx::FromRow)]
pub struct Memory {
    pub id: Uuid,
    pub project_name: String,
    pub client_name: String,
    pub api_key_label: String,
    pub content: String,
    pub metadata: Value,
    pub memory_kind: String,
    pub project_id: Option<Uuid>,
    pub source: String,
    pub summary: Option<String>,
    pub credibility: f64,
    pub use_count: i32,
    pub success_count: i32,
    pub fail_count: i32,
    pub created_at: Option<DateTime<Utc>>,
    #[sqlx(default)]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub score: Option<f64>,
    #[sqlx(default)]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub similarity: Option<f64>,
}

#[derive(Debug, Serialize)]
pub struct Page<T> {
    pub list: Vec<T>,
    pub total: i64,
    #[serde(rename = "pageSize")]
    pub page_size: i64,
    #[serde(rename = "pageNum")]
    pub page_num: i64,
}

impl<T> Page<T> {
    pub fn new(list: Vec<T>, total: i64, limit: i64, offset: i64) -> Self {
        Self {
            list,
            total,
            page_size: limit,
            page_num: if limit > 0 { offset / limit + 1 } else { 1 },
        }
    }
}

pub struct NewMemory<'a> {
    pub project_name: &'a str,
    pub content: &'a str,
    pub vector: &'a [f32],
    pub metadata: Value,
    pub client_name: &'a str,
    pub api_key_label: &'a str,
    pub memory_kind: &'a str,
    pub project_id: Option<Uuid>,
    pub source: &'a str,
    pub content_hash: Option<&'a str>,
}
