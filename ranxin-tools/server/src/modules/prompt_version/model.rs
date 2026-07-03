use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize, FromRow)]
pub struct PromptVersion {
    pub id: Uuid,
    pub prompt_item_id: Uuid,
    pub version_number: i32,
    pub source_type: String,
    pub input_prompt: String,
    pub output_prompt: String,
    pub input_image_url: Option<String>,
    pub effect_rating: Option<i16>,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePromptVersionReq {
    pub source_type: String,
    pub output_prompt: String,
    pub input_image_url: Option<String>,
    pub effect_rating: Option<i16>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateVersionRatingReq {
    pub effect_rating: Option<i16>,
}
