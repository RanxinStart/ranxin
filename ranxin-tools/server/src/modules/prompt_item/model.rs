use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize, FromRow)]
pub struct PromptItem {
    pub id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub current_prompt: String,
    pub pre_prompt_id: Option<Uuid>,
    pub effect_rating: Option<i16>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PrePromptSummary {
    pub id: Uuid,
    pub title: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct PromptItemDetail {
    #[serde(flatten)]
    pub item: PromptItem,
    pub pre_prompt: Option<PrePromptSummary>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePromptItemReq {
    pub name: String,
    pub description: Option<String>,
    pub current_prompt: String,
    pub pre_prompt_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePromptItemReq {
    pub name: String,
    pub description: Option<String>,
    pub current_prompt: String,
    pub pre_prompt_id: Option<Uuid>,
    pub effect_rating: Option<i16>,
}

#[derive(Debug, Deserialize)]
pub struct GenUploadUrlReq {
    pub filename: String,
    pub content_type: String,
}
