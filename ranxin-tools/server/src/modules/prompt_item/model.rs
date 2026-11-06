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
    pub parent_id: Option<Uuid>,
    pub notes: Option<String>,
    pub effect_rating: Option<i16>,
    pub category: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PromptItemImage {
    pub id: Uuid,
    pub prompt_item_id: Uuid,
    pub cos_key: String,
    pub cos_url: String,
    pub filename: Option<String>,
    pub image_type: String,
    pub sort_order: i32,
    pub content_hash: Option<String>,
    pub created_at: DateTime<Utc>,
}

impl crate::cos::CosObjectUrl for PromptItemImage {
    fn cos_key(&self) -> &str {
        &self.cos_key
    }
    fn cos_url_mut(&mut self) -> &mut String {
        &mut self.cos_url
    }
}

#[derive(Debug, Serialize, FromRow)]
pub struct PrePromptSummary {
    pub id: Uuid,
    pub title: String,
    pub content: String,
}

#[derive(Debug, Serialize)]
pub struct PromptItemWithImages {
    #[serde(flatten)]
    pub item: PromptItem,
    pub images: Vec<PromptItemImage>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PromptItemDetail {
    #[serde(flatten)]
    pub item: PromptItem,
    pub pre_prompt: Option<PrePromptSummary>,
    pub images: Vec<PromptItemImage>,
    pub children: Vec<PromptItemWithImages>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PromptItemListItem {
    #[sqlx(flatten)]
    #[serde(flatten)]
    pub item: PromptItem,
    pub result_count: i64,
}

/// 平铺结果列表行：子结果 + 所属场景名称与分类
#[derive(Debug, FromRow)]
pub struct PromptResultRow {
    #[sqlx(flatten)]
    pub item: PromptItem,
    pub parent_name: String,
    pub parent_category: String,
}

#[derive(Debug, Serialize)]
pub struct PromptResultListItem {
    #[serde(flatten)]
    pub item: PromptItem,
    pub parent_name: String,
    pub parent_category: String,
    pub images: Vec<PromptItemImage>,
}

// 创建顶层 Item
#[derive(Debug, Deserialize)]
pub struct CreatePromptItemReq {
    pub name: String,
    pub description: Option<String>,
    pub current_prompt: String,
    pub pre_prompt_id: Option<Uuid>,
    pub category: Option<String>,
}

// 创建子结果（可带图片）
#[derive(Debug, Deserialize)]
pub struct CreateResultReq {
    pub current_prompt: Option<String>,
    pub notes: Option<String>,
    pub images: Option<Vec<CreateImageReq>>,
}

#[derive(Debug, Deserialize)]
pub struct CreateImageReq {
    pub cos_key: String,
    pub cos_url: String,
    pub filename: Option<String>,
    pub image_type: String, // "input" or "output"
    pub sort_order: Option<i32>,
    pub content_hash: Option<String>,
}

// 图片拖拽排序（按 image_ids 顺序重写 sort_order）
#[derive(Debug, Deserialize)]
pub struct ReorderImagesReq {
    pub image_ids: Vec<Uuid>,
}

// 更新 Item
#[derive(Debug, Deserialize)]
pub struct UpdatePromptItemReq {
    pub name: Option<String>,
    pub description: Option<String>,
    pub current_prompt: Option<String>,
    pub pre_prompt_id: Option<Uuid>,
    pub notes: Option<String>,
    pub effect_rating: Option<i16>,
    pub category: Option<String>,
}

// 更新 current_prompt（保存按钮）
#[derive(Debug, Deserialize)]
pub struct UpdateCurrentPromptReq {
    pub current_prompt: String,
}

// fork 请求（基于某 prompt 创建顶层 Item）
#[derive(Debug, Deserialize, Default)]
pub struct ForkReq {
    pub current_prompt: Option<String>, // 可选，如果不传则用源 item 的 current_prompt
    pub name: Option<String>,
}
