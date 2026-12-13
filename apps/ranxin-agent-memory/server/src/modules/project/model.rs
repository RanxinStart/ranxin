use crate::modules::memory::model::{default_limit, search_limit, Memory};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, sqlx::FromRow)]
pub struct Project {
    pub id: Uuid,
    pub name: String,
    pub description: String,
    pub config: Value,
    pub created_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize)]
pub struct CreateProject {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub description: String,
}

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    #[serde(default = "default_limit")]
    pub limit: i64,
    #[serde(default)]
    pub offset: i64,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UploadDocument {
    #[serde(default)]
    pub content: String,
    #[serde(default)]
    pub title: String,
    #[serde(
        default,
        deserialize_with = "crate::modules::memory::model::nullable_metadata"
    )]
    pub metadata: Map<String, Value>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum Kinds {
    Csv(String),
    List(Vec<String>),
}
impl Kinds {
    pub fn csv(&self) -> String {
        match self {
            Self::Csv(s) => s.clone(),
            Self::List(items) => items.join(","),
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct SearchRequest {
    #[serde(default)]
    pub q: String,
    #[serde(default = "search_limit")]
    pub limit: i64,
    pub kinds: Option<Kinds>,
    pub client_name: Option<String>,
    pub source: Option<String>,
    pub api_key_label: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct DeleteQuery {
    #[serde(default)]
    pub whole_doc: bool,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Chunk {
    pub content: String,
    pub heading: String,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct DocumentSummary {
    pub doc_id: String,
    pub title: Option<String>,
    pub status: Option<String>,
    pub chunk_count: i64,
    pub updated_at: Option<DateTime<Utc>>,
    pub created_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct DocumentDetail {
    pub doc_id: String,
    pub title: Value,
    pub status: Value,
    pub chunk_count: usize,
    pub created_at: Option<DateTime<Utc>>,
    pub updated_at: Option<DateTime<Utc>>,
    pub chunks: Vec<Memory>,
}
