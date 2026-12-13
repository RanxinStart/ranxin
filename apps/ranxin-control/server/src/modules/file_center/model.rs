use chrono::{DateTime, Utc};
use serde::Serialize;
use uuid::Uuid;

#[derive(sqlx::FromRow, Serialize)]
pub struct FileObject {
    pub id: Uuid,
    pub project: String,
    pub sha256: String,
    pub byte_size: i64,
    pub created_at: DateTime<Utc>,
}
