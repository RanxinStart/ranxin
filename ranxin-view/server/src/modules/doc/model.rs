use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocEntry {
    pub slug: String,
    pub title: String,
    pub date: String,
    pub tags: Vec<String>,
    pub category: String,
    pub cover: Option<String>,
    pub summary: String,
    pub status: String,
    pub file_path: String,
    /// 正文内容。列表接口通过 DocSummary 隔离，不依赖 serde skip。
    pub content: String,
    pub version: i32,
}

/// 列表/摘要视图（不含 content）
#[derive(Debug, Clone, Serialize)]
pub struct DocSummary {
    pub slug: String,
    pub title: String,
    pub date: String,
    pub tags: Vec<String>,
    pub category: String,
    pub cover: Option<String>,
    pub summary: String,
    pub status: String,
    pub file_path: String,
    pub version: i32,
}

impl From<DocEntry> for DocSummary {
    fn from(d: DocEntry) -> Self {
        Self {
            slug: d.slug,
            title: d.title,
            date: d.date,
            tags: d.tags,
            category: d.category,
            cover: d.cover,
            summary: d.summary,
            status: d.status,
            file_path: d.file_path,
            version: d.version,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateDocRequest {
    pub title: String,
    pub category: String,
    pub date: Option<String>,
    pub tags: Option<Vec<String>>,
    pub summary: Option<String>,
    pub status: Option<String>,
    pub content: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateDocRequest {
    pub title: Option<String>,
    pub category: Option<String>,
    pub date: Option<String>,
    pub tags: Option<Vec<String>>,
    pub summary: Option<String>,
    pub status: Option<String>,
    pub content: Option<String>,
    /// 乐观锁：客户端提供当前 version，服务端更新时校验
    pub version: Option<i32>,
}

/// 列表查询参数
pub struct ListParams<'a> {
    pub category: Option<&'a str>,
    pub status: Option<&'a str>,
    pub query: Option<&'a str>,
}
