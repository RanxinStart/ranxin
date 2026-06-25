use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocEntry {
    pub slug: String,
    pub title: String,
    pub date: String,
    pub tags: Vec<String>,
    pub category: String,
    pub cover: Option<String>,
    pub summary: String,
    pub status: String,
    pub file_path: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateDocRequest {
    pub title: String,
    pub category: String,
    pub date: Option<String>,
    pub tags: Option<Vec<String>>,
    pub summary: Option<String>,
    pub status: Option<String>,
    pub content: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateDocRequest {
    pub title: Option<String>,
    pub category: Option<String>,
    pub date: Option<String>,
    pub tags: Option<Vec<String>>,
    pub summary: Option<String>,
    pub status: Option<String>,
    pub content: Option<String>,
}
