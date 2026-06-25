use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CategoryEntry {
    pub slug: String,
    pub title: String,
    pub icon: String,
    pub description: String,
    pub dir_path: String,
    pub doc_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct CreateCategoryRequest {
    pub slug: String,
    pub title: String,
    pub icon: Option<String>,
    pub description: Option<String>,
}
