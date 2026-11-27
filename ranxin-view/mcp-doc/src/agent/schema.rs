use serde::Deserialize;
use utoipa::ToSchema;

// ─── 文档 ─────────────────────────────────────────────────────────────────

/// 创建文档。slug 由后端按分类与标题生成。
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateDocument {
    /// 文档标题
    #[schema(example = "Axum 中间件顺序")]
    pub title: String,
    /// 分类，必须从预设值中选择：web / system / tools / language / debug / article / ai-docs / life
    #[schema(example = "system")]
    pub category: String,
    /// Markdown 正文
    pub content: String,
    /// 摘要，留空由后端从正文提取
    #[serde(default)]
    pub summary: Option<String>,
    /// 标签
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    /// 状态，缺省 draft
    #[serde(default)]
    #[schema(example = "draft")]
    pub status: Option<String>,
}

/// 列出文档摘要。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ListDocuments {
    /// 按分类过滤
    #[serde(default)]
    pub category: Option<String>,
    /// 按状态过滤，如 draft / published
    #[serde(default)]
    pub status: Option<String>,
    /// 关键词，匹配标题、摘要与分类
    #[serde(default)]
    pub q: Option<String>,
}

/// 按关键词搜索文档。
#[derive(Debug, Deserialize, ToSchema)]
pub struct SearchDocuments {
    /// 搜索关键词
    pub query: String,
}

/// 读取单篇文档。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReadDocument {
    /// 文档 slug，可能包含分类前缀与中文
    #[schema(example = "system/axum-中间件顺序")]
    pub slug: String,
}

/// 更新文档，只改传入的字段。
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdateDocument {
    /// 文档 slug
    pub slug: String,
    /// 新正文
    #[serde(default)]
    pub content: Option<String>,
    /// 新标题
    #[serde(default)]
    pub title: Option<String>,
    /// 新标签，传空数组表示清空
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    /// 新状态
    #[serde(default)]
    pub status: Option<String>,
    /// 新摘要
    #[serde(default)]
    pub summary: Option<String>,
}

/// 软删除文档。
#[derive(Debug, Deserialize, ToSchema)]
pub struct DeleteDocument {
    /// 文档 slug
    pub slug: String,
}

/// 从回收站还原文档。
#[derive(Debug, Deserialize, ToSchema)]
pub struct RestoreDocument {
    /// 文档 slug
    pub slug: String,
}

/// 回滚文档到指定历史版本。
#[derive(Debug, Deserialize, ToSchema)]
pub struct RollbackDocument {
    /// 文档 slug
    pub slug: String,
    /// 目标版本号
    #[schema(example = 3)]
    pub target_version: i64,
}

/// 列出文档历史版本。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ListDocumentVersions {
    /// 文档 slug
    pub slug: String,
}

// ─── 照片日记 ─────────────────────────────────────────────────────────────

/// 颁发 COS 预签名上传 URL。
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreatePhotoUpload {
    /// 原始文件名
    #[schema(example = "2026-11-27-night.png")]
    pub filename: String,
    /// 仅允许 image/jpeg、image/png、image/webp、image/gif
    #[schema(example = "image/png")]
    pub content_type: String,
}

/// 注册已直传到 COS 的图片。
#[derive(Debug, Deserialize, ToSchema)]
pub struct RegisterPhotoDiary {
    /// create_photo_upload 返回的 cos_key，原样回传
    pub cos_key: String,
    /// 原始文件名
    pub filename: String,
    /// 日记标题
    #[serde(default)]
    pub title: Option<String>,
    /// 日记正文，画廊打开时展示
    #[serde(default)]
    pub description: Option<String>,
    /// 日记日期 YYYY-MM-DD，缺省当天
    #[serde(default)]
    #[schema(example = "2026-11-27")]
    pub diary_date: Option<String>,
    /// 像素宽度
    #[serde(default)]
    pub width: Option<i64>,
    /// 像素高度
    #[serde(default)]
    pub height: Option<i64>,
}

/// 列出照片日记。
#[derive(Debug, Deserialize, ToSchema)]
pub struct ListPhotoDiaries {
    /// 是否包含已下架与已删除记录
    #[serde(default)]
    pub include_hidden: Option<bool>,
}

/// 更新照片日记的文案与状态。
#[derive(Debug, Deserialize, ToSchema)]
pub struct UpdatePhotoDiary {
    /// 记录 id
    pub id: i64,
    /// 日记标题
    #[serde(default)]
    pub title: Option<String>,
    /// 日记正文
    #[serde(default)]
    pub description: Option<String>,
    /// 日记日期 YYYY-MM-DD
    #[serde(default)]
    pub diary_date: Option<String>,
    /// 排序权重，数字小的靠前
    #[serde(default)]
    pub sort_order: Option<i64>,
    /// active 上架，hidden 下架
    #[serde(default)]
    pub status: Option<String>,
}

/// 软删除照片日记。
#[derive(Debug, Deserialize, ToSchema)]
pub struct DeletePhotoDiary {
    /// 记录 id
    pub id: i64,
}

// ─── 公共校验 ─────────────────────────────────────────────────────────────

/// slug 可能含中文与 `/`，只挡会改变 URL 语义的字符。
pub fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug.len() <= 200
        && !slug.contains('?')
        && !slug.contains('#')
        && !slug.contains('\\')
        && !slug.chars().any(char::is_whitespace)
}
