use actix_web::{web, HttpRequest, HttpResponse};
use serde::Deserialize;
use sqlx::PgPool;

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::middleware;
use crate::modules::doc::model::{CreateDocRequest, DocEntry, DocSummary, ListParams, UpdateDocRequest};
use crate::modules::doc::service;
use crate::modules::doc::scanner;

#[derive(Deserialize)]
pub struct ListQuery {
    pub category: Option<String>,
    pub status: Option<String>,
    pub q: Option<String>,
}

/// GET /api/docs
pub async fn list_docs(
    query: web::Query<ListQuery>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    let docs = service::list_docs(
        &pool,
        ListParams {
            category: query.category.as_deref(),
            status: query.status.as_deref(),
            query: query.q.as_deref(),
        },
    )
    .await?;

    // 列表接口返回 DocSummary（不含 content）
    let summaries: Vec<DocSummary> = docs.into_iter().map(DocSummary::from).collect();
    Ok(HttpResponse::Ok().json(summaries))
}

/// GET /api/docs/{slug}
pub async fn get_doc(
    path: web::Path<String>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    let slug = path.into_inner();
    let doc = service::get_doc_by_slug(&pool, &slug).await?;
    Ok(HttpResponse::Ok().json(doc))
}

/// POST /api/docs (auth required)
pub async fn create_doc(
    req: HttpRequest,
    body: web::Json<CreateDocRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    // Input validation
    let title = body.title.trim();
    let category = body.category.trim();
    if title.is_empty() {
        return Err(AppError::BadRequest("title cannot be empty".to_string()));
    }
    if category.is_empty() {
        return Err(AppError::BadRequest("category cannot be empty".to_string()));
    }

    let date = body
        .date
        .clone()
        .unwrap_or_else(|| chrono::Utc::now().format("%Y-%m-%d").to_string());
    let tags = body.tags.clone().unwrap_or_default();
    let summary = body.summary.clone().unwrap_or_default();
    let status = body.status.clone().unwrap_or_else(|| "draft".to_string());
    let content = body.content.clone().unwrap_or_default();

    let slug = format!("{}/{}", category, slugify(title));

    if slug.is_empty() || slug == "/" {
        return Err(AppError::BadRequest(
            "cannot generate a valid slug from the given title".to_string(),
        ));
    }

    // 检查 slug 不重复
    if service::get_doc_by_slug(&pool, &slug).await.is_ok() {
        return Err(AppError::BadRequest(format!(
            "Document '{}' already exists",
            slug
        )));
    }

    let doc = DocEntry {
        slug: slug.clone(),
        title: title.to_string(),
        date,
        tags,
        category: category.to_string(),
        cover: None,
        summary,
        status,
        file_path: format!("{}/index.md", slug),
        content,
        version: 1,
    };

    service::create_doc(&pool, &doc).await?;

    Ok(HttpResponse::Created().json(doc))
}

/// DELETE /api/docs/{slug} (auth required)
pub async fn delete_doc(
    req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    let slug = path.into_inner();
    service::delete_doc(&pool, &slug).await?;

    Ok(HttpResponse::Ok().json(serde_json::json!({ "deleted": slug })))
}

/// PUT /api/docs/{slug} (auth required)
pub async fn update_doc(
    req: HttpRequest,
    path: web::Path<String>,
    body: web::Json<UpdateDocRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    let slug = path.into_inner();

    // 先读出原 doc 用于字段合并
    let existing = service::get_doc_by_slug(&pool, &slug).await?;

    let title = body.title.as_deref().unwrap_or(&existing.title);
    let category = body.category.as_deref().unwrap_or(&existing.category);
    let date = body.date.as_deref().unwrap_or(&existing.date);
    let status = body.status.as_deref().unwrap_or(&existing.status);
    let summary = body.summary.as_deref().unwrap_or(&existing.summary);
    let tags = body.tags.as_deref().unwrap_or(&existing.tags);
    let content = body.content.as_deref().unwrap_or(&existing.content);

    let updated = service::update_doc(
        &pool,
        &slug,
        title,
        date,
        category,
        tags,
        summary,
        status,
        content,
        body.version,
    )
    .await?;

    Ok(HttpResponse::Ok().json(updated))
}

/// GET /api/docs/{slug}/raw
///
/// 单篇导出：返回原始 markdown 文件内容（frontmatter + body），
/// 浏览器直接下载，文件名为 slug 末段 + .md
pub async fn get_doc_raw(
    path: web::Path<String>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    let slug = path.into_inner();
    let doc = service::get_doc_by_slug(&pool, &slug).await?;
    let md = scanner::build_markdown_from_doc(&doc);

    // 文件名：取 slug 末段，避免路径分隔符
    let filename = slug
        .rsplit('/')
        .next()
        .unwrap_or("document")
        .to_string();

    Ok(HttpResponse::Ok()
        .content_type("text/markdown; charset=utf-8")
        .insert_header(("Content-Disposition", format!("attachment; filename=\"{}.md\"", filename)))
        .body(md))
}

/// Slugify: supports ASCII and CJK characters.
/// CJK characters are kept as-is; ASCII is lowercased and kebab-cased.
fn slugify(s: &str) -> String {
    let mut result = String::new();
    let mut last_was_dash = true; // start with dash = skip leading dashes

    for c in s.chars() {
        if c.is_ascii_alphanumeric() {
            result.push(c.to_ascii_lowercase());
            last_was_dash = false;
        } else if c == '_' || c == ' ' || c == '-' {
            if !last_was_dash {
                result.push('-');
                last_was_dash = true;
            }
        } else if is_cjk(c) {
            // Keep CJK characters as-is
            result.push(c);
            last_was_dash = false;
        } else {
            // Other characters (punctuation, etc.) → dash
            if !last_was_dash {
                result.push('-');
                last_was_dash = true;
            }
        }
    }

    // Trim trailing dash
    result.trim_end_matches('-').to_string()
}

/// Check if a character is in CJK Unified Ideographs range.
fn is_cjk(c: char) -> bool {
    matches!(c,
        '\u{4E00}'..='\u{9FFF}' |   // CJK Unified Ideographs
        '\u{3400}'..='\u{4DBF}' |   // CJK Unified Ideographs Extension A
        '\u{F900}'..='\u{FAFF}'     // CJK Compatibility Ideographs
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_slugify_ascii() {
        assert_eq!(slugify("Hello World"), "hello-world");
        assert_eq!(slugify("  spaces  "), "spaces");
        assert_eq!(slugify("multiple---dashes"), "multiple-dashes");
    }

    #[test]
    fn test_slugify_cjk() {
        assert_eq!(slugify("你好世界"), "你好世界");
        assert_eq!(slugify("Rust 入门指南"), "rust-入门指南");
    }

    #[test]
    fn test_slugify_mixed() {
        assert_eq!(slugify("Hello 世界!"), "hello-世界");
    }

    #[test]
    fn test_slugify_empty() {
        assert_eq!(slugify(""), "");
        assert_eq!(slugify("   "), "");
    }
}
