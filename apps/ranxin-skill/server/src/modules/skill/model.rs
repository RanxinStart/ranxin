use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Deserialize)]
pub struct Search {
    pub q: Option<String>,
    pub folder_id: Option<Uuid>,
    pub create_folder: Option<String>,
    pub folder_description: Option<String>,
    pub tags: Option<String>,
    pub version: Option<String>,
}

#[derive(Clone, Serialize, sqlx::FromRow, utoipa::ToSchema)]
pub struct Revision {
    #[schema(value_type = String, format = "uuid")]
    pub id: Uuid,
    pub name: String,
    pub version: String,
    pub description: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing)]
    pub file_id: Uuid,
    pub sha256: String,
    pub author_id: i32,
    #[schema(value_type = String, format = "date-time")]
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct Uploaded {
    #[serde(flatten)]
    pub draft: Revision,
    #[schema(value_type = String, format = "uuid")]
    pub folder_id: Uuid,
    /// true 表示已自动发布，false 表示已保存为草稿。
    pub published: bool,
}

#[derive(Clone, Serialize, sqlx::FromRow, utoipa::ToSchema)]
pub struct Release {
    pub name: String,
    #[schema(value_type = String, format = "uuid")]
    pub folder_id: Uuid,
    pub version: String,
    pub description: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing)]
    pub file_id: Uuid,
    pub sha256: String,
    #[schema(value_type = String, format = "date-time")]
    pub published_at: DateTime<Utc>,
    pub active: bool,
}

#[derive(Serialize, sqlx::FromRow, utoipa::ToSchema)]
pub struct ArchivedSkill {
    pub name: String,
    pub active_version: Option<String>,
    #[schema(value_type = String, format = "date-time")]
    pub archived_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct Confirm {
    pub sha256: String,
}
