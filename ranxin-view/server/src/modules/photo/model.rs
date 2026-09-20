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
