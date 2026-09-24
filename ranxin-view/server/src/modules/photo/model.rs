use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};

/// Cyberpunk 画廊照片日记（对应 cyberpunk_photos 表）
///
/// 「照片日记」实体：画面（COS）+ 文案（description 为日记正文）+
/// diary_date（日记日期，与入库时间解耦，MCP 自动写日记时可回填）。
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct CyberpunkPhoto {
    pub id: i64,
    pub cos_key: String,
    pub cos_url: String,
    pub filename: String,
    /// 日记标题（空则前端回退文件名）
    pub title: String,
    /// 日记正文
    pub description: String,
    /// 日记日期（YYYY-MM-DD）；NULL 时前端回退 created_at
    pub diary_date: Option<NaiveDate>,
    pub width: i32,
    pub height: i32,
    pub size_bytes: i64,
    pub mime_type: String,
    pub sort_order: i32,
    pub status: String,
    /// 来源：manual（管理端手工上传）| mcp（MCP 自动处理，预留）
    pub source: String,
    /// 操作者：JWT 用户名或 MCP client_name
    pub uploaded_by: String,
    /// 多质量变体：{"100": {cos_key, cos_url, mime_type, size_bytes}, "40": {...}}
    /// 键为质量档位（1..=100）；老记录为 {}，前端回退 cos_url
    pub variants: serde_json::Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// POST /api/photos/upload 请求体（图片二进制 base64 编码）
#[derive(Debug, Deserialize)]
pub struct UploadPhotoRequest {
    /// 原始文件名（用于展示与扩展名推断）
    pub filename: String,
    /// 图片 MIME 类型（image/jpeg | image/png | image/webp | image/gif）
    pub content_type: String,
    /// 图片二进制内容的 base64 编码（可带 data URL 前缀，服务端容错剥离）
    pub data_base64: String,
    /// 日记标题
    pub title: Option<String>,
    /// 日记正文
    pub description: Option<String>,
    /// 日记日期（YYYY-MM-DD，可选；缺省为上传当天）
    pub diary_date: Option<String>,
    pub width: Option<i32>,
    pub height: Option<i32>,
    /// 变体质量档（1..=100，可多个，最多 4 个；缺省 [100, 40]）
    pub ratios: Option<Vec<u8>>,
    /// 变体是否转 webp（缺省 true）
    pub webp: Option<bool>,
}

/// PUT /api/photos/{id} 请求体（部分更新，None 表示不修改）
#[derive(Debug, Deserialize)]
pub struct UpdatePhotoRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    /// 日记日期（YYYY-MM-DD）；传空串清除
    pub diary_date: Option<String>,
    pub sort_order: Option<i32>,
    /// active | hidden | deleted（deleted 等价于软删）
    pub status: Option<String>,
}

/// POST /api/photos/upload-url 请求体（两步直传模式第一步：颁发预签名 URL）
#[derive(Debug, Deserialize)]
pub struct CreateUploadUrlRequest {
    /// 原始文件名（用于扩展名推断与展示）
    pub filename: String,
    /// 图片 MIME 类型（image/jpeg | image/png | image/webp | image/gif）
    pub content_type: String,
    /// 客户端声明的大小（字节，可选；仅用于提前拒绝明显超限的请求）
    pub size_bytes: Option<i64>,
}

/// POST /api/photos/upload-url 响应体
#[derive(Debug, Serialize)]
pub struct CreateUploadUrlResult {
    /// COS 预签名 PUT URL（有效期 1 小时）
    pub upload_url: String,
    /// COS 对象 key（注册时必须原样回传）
    pub cos_key: String,
    /// 对象的公网访问 URL
    pub cos_url: String,
    /// HTTP 方法与请求头要求（COS 签名绑定 content-type）
    pub method: String,
    pub headers: std::collections::HashMap<String, String>,
    /// URL 有效期（秒）
    pub expires_in: i64,
}

/// POST /api/photos 请求体（两步直传模式第二步：注册入库）
#[derive(Debug, Deserialize)]
pub struct RegisterPhotoRequest {
    /// COS 对象 key（必须来自 upload-url 颁发，前缀与命名格式均校验）
    pub cos_key: String,
    /// 原始文件名
    pub filename: String,
    /// 日记标题
    pub title: Option<String>,
    /// 日记正文
    pub description: Option<String>,
    /// 日记日期（YYYY-MM-DD，可选；缺省为当天）
    pub diary_date: Option<String>,
    pub width: Option<i32>,
    pub height: Option<i32>,
    /// 变体质量档（1..=100，可多个，最多 4 个；缺省 [100, 40]）
    pub ratios: Option<Vec<u8>>,
    /// 变体是否转 webp（缺省 true）
    pub webp: Option<bool>,
}
