use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct Scene {
    pub id: Uuid,
    pub name: String,
    pub description: Option<String>,
    pub prompt_template: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct SceneImage {
    pub id: Uuid,
    pub scene_id: Uuid,
    pub result_id: Option<Uuid>,
    pub cos_key: String,
    pub cos_url: String,
    pub filename: String,
    pub caption: Option<String>,
    pub sort_order: i32,
    pub created_at: DateTime<Utc>,
}

impl crate::cos::CosObjectUrl for SceneImage {
    fn cos_key(&self) -> &str {
        &self.cos_key
    }
    fn cos_url_mut(&mut self) -> &mut String {
        &mut self.cos_url
    }
}

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct SceneResult {
    pub id: Uuid,
    pub scene_id: Uuid,
    pub name: String,
    pub notes: Option<String>,
    pub result_meta: Option<serde_json::Value>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateSceneReq {
    pub name: String,
    pub description: Option<String>,
    pub prompt_template: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateSceneReq {
    pub name: Option<String>,
    pub description: Option<String>,
    pub prompt_template: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct GenUploadUrlReq {
    pub filename: String,
    pub content_type: String,
}

#[derive(Debug, Deserialize)]
pub struct RegisterImageReq {
    pub cos_key: String,
    pub cos_url: String,
    pub filename: String,
    pub caption: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateResultReq {
    pub name: String,
    pub notes: Option<String>,
    pub prompt: String,
    pub result_meta: Option<serde_json::Value>,
}
