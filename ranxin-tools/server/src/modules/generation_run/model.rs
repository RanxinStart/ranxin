use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize, FromRow)]
pub struct GenerationRun {
    pub id: Uuid,
    pub prompt_item_id: Uuid,
    pub prompt_version_id: Option<Uuid>,
    pub input_image_url: Option<String>,
    pub effect_rating: Option<i16>,
    pub notes: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct GenerationRunImage {
    pub id: Uuid,
    pub run_id: Uuid,
    pub cos_key: String,
    pub cos_url: String,
    pub filename: Option<String>,
    pub sort_order: i32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct GenerationRunDetail {
    #[serde(flatten)]
    pub run: GenerationRun,
    pub images: Vec<GenerationRunImage>,
}

#[derive(Debug, Deserialize)]
pub struct OutputImageReq {
    pub cos_key: String,
    pub cos_url: String,
    pub filename: Option<String>,
    pub sort_order: i32,
}

#[derive(Debug, Deserialize)]
pub struct CreateGenerationRunReq {
    pub input_image_url: Option<String>,
    pub output_images: Vec<OutputImageReq>,
    pub effect_rating: Option<i16>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRunRatingReq {
    pub effect_rating: Option<i16>,
    pub notes: Option<String>,
}
