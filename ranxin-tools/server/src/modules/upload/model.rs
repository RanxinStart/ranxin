use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

/// 全局图片注册表记录
///
/// 每个 content_hash 对应一条记录，作为跨模块去重的单一事实来源。
/// 模块自有的图片表（如 prompt_item_images）仍保留各自的引用记录，
/// 但去重决策由本表负责。
#[derive(Debug, Serialize, FromRow)]
pub struct UploadedImage {
    pub id: Uuid,
    pub content_hash: String,
    pub cos_key: String,
    pub cos_url: String,
    pub content_type: Option<String>,
    pub size_bytes: Option<i64>,
    pub app: String,
    pub tool: String,
    pub created_at: DateTime<Utc>,
}

impl crate::cos::CosObjectUrl for UploadedImage {
    fn cos_key(&self) -> &str {
        &self.cos_key
    }
    fn cos_url_mut(&mut self) -> &mut String {
        &mut self.cos_url
    }
}

/// 生成上传预签名 URL 请求
///
/// - `app` / `tool`：COS 路径层级，决定 object_key 为 `{app}/{tool}/{hash}.webp`
/// - `content_hash`：前端计算的 WebP blob SHA-256，去重依据
/// - `size_bytes`：前端申报的图片大小（可选），超限时在签发前直接拦截
#[derive(Debug, Deserialize)]
pub struct GenUploadUrlReq {
    pub content_hash: String,
    pub content_type: String,
    pub app: String,
    pub tool: String,
    pub size_bytes: Option<i64>,
}

/// 确认上传请求
///
/// 前端 PUT 成功后调用，将记录写入全局注册表。
/// 使用 ON CONFLICT (content_hash) DO UPDATE 保证幂等。
#[derive(Debug, Deserialize)]
pub struct ConfirmUploadReq {
    pub content_hash: String,
    pub cos_key: String,
    pub cos_url: String,
    pub content_type: Option<String>,
    pub size_bytes: Option<i64>,
    pub app: String,
    pub tool: String,
}
