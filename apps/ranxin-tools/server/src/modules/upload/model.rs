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
/// - `app` / `tool`：COS 路径层级，决定 object_key 为 `{app}/{tool}/{hash}.{ext}`
/// - `content_hash`：前端计算的最终上传字节 SHA-256（位图为 WebP、SVG 为原始字节），去重依据
/// - `content_type`：真实 MIME，决定对象扩展名（如 `image/svg+xml` → `.svg`）与 PUT 头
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
/// `content_type` 必须与 `cos_key` 后缀对应（webp/png/jpg/gif/avif/svg），
/// 否则展示端会按错误类型解码。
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
