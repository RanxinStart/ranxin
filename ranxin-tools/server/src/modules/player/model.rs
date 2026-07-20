use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Player {
    pub id: Uuid,
    pub nickname: String,
    pub notes: Option<String>,
    pub sort_order: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePlayerReq {
    pub nickname: String,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePlayerReq {
    pub nickname: Option<String>,
    pub notes: Option<Option<String>>,  // None=不改, Some(None)=清空, Some(Some(x))=更新
    pub sort_order: Option<i32>,
}
