use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Deserialize)]
pub struct Search {
    pub q: Option<String>,
    pub folder_id: Option<Uuid>,
    pub create_folder: Option<String>,
    pub tags: Option<String>,
    pub version: Option<String>,
}

#[derive(Clone, Serialize, sqlx::FromRow)]
pub struct Revision {
    pub id: Uuid,
    pub name: String,
    pub version: String,
    pub description: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing)]
    pub file_id: Uuid,
    pub sha256: String,
    pub author_id: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize)]
pub struct Uploaded {
    #[serde(flatten)]
    pub draft: Revision,
    pub folder_id: Uuid,
    pub published: bool,
}

#[derive(Clone, Serialize, sqlx::FromRow)]
pub struct Release {
    pub name: String,
    pub folder_id: Uuid,
    pub version: String,
    pub description: String,
    pub tags: Vec<String>,
    #[serde(skip_serializing)]
    pub file_id: Uuid,
    pub sha256: String,
    pub published_at: DateTime<Utc>,
    pub active: bool,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct ArchivedSkill {
    pub name: String,
    pub active_version: Option<String>,
    pub archived_at: DateTime<Utc>,
}

#[derive(Deserialize)]
pub struct Confirm {
    pub sha256: String,
}
