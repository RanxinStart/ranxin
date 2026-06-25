use actix_web::{web, HttpRequest, HttpResponse};
use serde::Deserialize;
use std::sync::Mutex;

use rusqlite::Connection;

use crate::auth::middleware;
use crate::config::Config;
use crate::error::AppError;
use crate::models::doc::{CreateDocRequest, UpdateDocRequest};
use crate::services::{doc_service, scanner};

#[derive(Deserialize)]
pub struct ListQuery {
    pub category: Option<String>,
    pub status: Option<String>,
    pub q: Option<String>,
}

/// GET /api/docs
pub async fn list_docs(
    query: web::Query<ListQuery>,
    db: web::Data<Mutex<Connection>>,
) -> Result<HttpResponse, AppError> {
    let docs = doc_service::list_docs(
        &db,
        query.category.as_deref(),
        query.status.as_deref(),
        query.q.as_deref(),
    )?;
    Ok(HttpResponse::Ok().json(docs))
}

/// GET /api/docs/{slug}
pub async fn get_doc(
    path: web::Path<String>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    let slug = path.into_inner();
    let content = scanner::read_doc_content(&config.docs_dir, &slug)?;
    Ok(HttpResponse::Ok().json(serde_json::json!({
        "slug": slug,
        "content": content
    })))
}

/// POST /api/docs (auth required)
pub async fn create_doc(
    req: HttpRequest,
    body: web::Json<CreateDocRequest>,
    config: web::Data<Config>,
    db: web::Data<Mutex<Connection>>,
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

    let doc = scanner::create_doc(
        &config.docs_dir,
        &slug,
        title,
        category,
        &date,
        &tags,
        &summary,
        &status,
        &content,
    )?;

    // Sync to DB
    doc_service::sync_to_db(&db, &config.docs_dir)?;

    Ok(HttpResponse::Created().json(doc))
}

/// DELETE /api/docs/{slug} (auth required)
pub async fn delete_doc(
    req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
    db: web::Data<Mutex<Connection>>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    let slug = path.into_inner();
    scanner::delete_doc(&config.docs_dir, &slug)?;

    // Sync to DB
    doc_service::sync_to_db(&db, &config.docs_dir)?;

    Ok(HttpResponse::Ok().json(serde_json::json!({ "deleted": slug })))
}

/// PUT /api/docs/{slug} (auth required)
pub async fn update_doc(
    req: HttpRequest,
    path: web::Path<String>,
    body: web::Json<UpdateDocRequest>,
    config: web::Data<Config>,
    db: web::Data<Mutex<Connection>>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    let slug = path.into_inner();

    // Read existing content
    let existing = scanner::read_doc_content(&config.docs_dir, &slug)?;
    let parsed = scanner::parse_frontmatter(&existing);

    // Build updated frontmatter
    let title = body.title.as_deref().unwrap_or_else(|| {
        parsed.frontmatter.get("title").map(|s| s.as_str()).unwrap_or("Untitled")
    });
    let category = body.category.as_deref().unwrap_or_else(|| {
        parsed.frontmatter.get("category").map(|s| s.as_str()).unwrap_or("uncategorized")
    });
    let date = body.date.as_deref().unwrap_or_else(|| {
        parsed.frontmatter.get("date").map(|s| s.as_str()).unwrap_or("")
    });
    let status = body.status.as_deref().unwrap_or_else(|| {
        parsed.frontmatter.get("status").map(|s| s.as_str()).unwrap_or("draft")
    });
    let summary = body.summary.as_deref().unwrap_or_else(|| {
        parsed.frontmatter.get("summary").map(|s| s.as_str()).unwrap_or("")
    });

    // Fix lifetime issue: parse tags into owned Vec before using
    let parsed_tags: Vec<String> = parsed
        .frontmatter
        .get("tags")
        .map(|s| {
            if s.starts_with('[') && s.ends_with(']') {
                s[1..s.len() - 1]
                    .split(',')
                    .map(|t| t.trim().trim_matches('"').trim_matches('\'').to_string())
                    .collect()
            } else {
                vec![]
            }
        })
        .unwrap_or_default();

    let tags = body.tags.as_deref().unwrap_or(parsed_tags.as_ref());
    let content = body.content.as_deref().unwrap_or(&parsed.body);
    let tags_str = tags.join(", ");

    let new_content = format!(
        "---\ntitle: {}\ndate: {}\ncategory: {}\ntags: [{}]\nstatus: {}\nsummary: {}\n---\n\n{}",
        title, date, category, tags_str, status, summary, content
    );

    let dir_path = std::path::Path::new(&config.docs_dir).join(&slug);
    let file_path = dir_path.join("index.md");
    std::fs::write(&file_path, new_content)?;

    // Sync to DB
    doc_service::sync_to_db(&db, &config.docs_dir)?;

    Ok(HttpResponse::Ok().json(serde_json::json!({ "slug": slug, "updated": true })))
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
