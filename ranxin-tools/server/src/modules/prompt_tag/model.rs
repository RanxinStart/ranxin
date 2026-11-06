use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct PromptTag {
    pub id: Uuid,
    pub name: String,
    pub created_at: DateTime<Utc>,
}

/// 标签列表项：附带到使用该标签的图片数量
#[derive(Debug, Serialize, FromRow)]
pub struct PromptTagListItem {
    #[sqlx(flatten)]
    #[serde(flatten)]
    pub tag: PromptTag,
    pub image_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct CreatePromptTagReq {
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePromptTagReq {
    pub name: String,
}

/// 给单张图片重设标签集合
#[derive(Debug, Deserialize)]
pub struct SetImageTagsReq {
    pub tag_ids: Vec<Uuid>,
}
