use serde::Deserialize;

#[derive(Deserialize)]
pub struct UploadRequest {
    /// Document slug, e.g. "ai-docs/my-article"
    pub slug: String,
    /// Original filename, e.g. "photo.jpg"
    pub filename: String,
    /// Base64-encoded file content
    pub content_base64: String,
}

#[derive(Deserialize)]
pub struct ExportQuery {
    /// 按分类过滤；不传则全量导出
    pub category: Option<String>,
    /// 按状态过滤（默认 published，传 `*` 表示全部）
    /// 简化：未传则不做状态过滤
    pub status: Option<String>,
}
