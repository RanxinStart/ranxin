use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// 参考图库记录
///
/// 长期存储用户常用参考图片，跨 Prompt 复用。
/// content_hash 关联 uploaded_images 全局去重层，COS 对象由该层管理。
#[derive(Debug, Serialize, FromRow)]
pub struct ReferenceImage {
    pub id: Uuid,
    pub cos_key: String,
    pub cos_url: String,
    pub filename: Option<String>,
    pub content_hash: Option<String>,
    pub label: Option<String>,
    pub sort_order: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

impl crate::cos::CosObjectUrl for ReferenceImage {
    fn cos_key(&self) -> &str {
        &self.cos_key
    }
    fn cos_url_mut(&mut self) -> &mut String {
        &mut self.cos_url
    }
}

/// 新增参考图请求
///
/// 前端完成上传（走 /api/uploads 公共接口）后，用返回的 cos_key/cos_url
/// 调用本接口注册到参考图库。
#[derive(Debug, Deserialize)]
pub struct CreateReferenceImageReq {
    pub cos_key: String,
    pub cos_url: String,
    pub filename: Option<String>,
    pub content_hash: Option<String>,
    pub label: Option<String>,
}

/// 更新参考图（目前仅支持改 label）
#[derive(Debug, Deserialize)]
pub struct UpdateReferenceImageReq {
    pub label: Option<String>,
    pub sort_order: Option<i32>,
}
