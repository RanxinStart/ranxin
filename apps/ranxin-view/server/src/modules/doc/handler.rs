use actix_web::{web, HttpMessage, HttpRequest, HttpResponse};
use serde::Deserialize;
use sqlx::PgPool;

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::middleware;
use crate::modules::auth::model::Claims;
use crate::modules::doc::model::{
    CreateDocRequest, DocEntry, DocSummary, ListParams, PurgeRequest, RollbackRequest, UpdateDocRequest,
};
use crate::modules::doc::service;
use crate::modules::doc::scanner;

#[derive(Deserialize)]
pub struct ListQuery {
    pub category: Option<String>,
    pub status: Option<String>,
    pub q: Option<String>,
}

#[derive(Deserialize)]
pub struct AuditLogQuery {
    pub slug: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

/// 从请求扩展中取出 JWT 用户名（sub）作为操作者；未取到则返回空串。
fn actor_of(req: &HttpRequest) -> String {
    req.extensions()
        .get::<Claims>()
        .map(|c| c.sub.clone())
        .unwrap_or_default()
}

/// GET /api/docs
pub async fn list_docs(
    req: HttpRequest,
    query: web::Query<ListQuery>,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    if req.headers().contains_key("X-MCP-Delegation"){middleware::authenticate(&req,config.as_ref()).await?;}else{middleware::touch_api_key_if_present(&req,config.as_ref());}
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
    req: HttpRequest,
    path: web::Path<String>,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    if req.headers().contains_key("X-MCP-Delegation"){middleware::authenticate(&req,config.as_ref()).await?;}else{middleware::touch_api_key_if_present(&req,config.as_ref());}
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
    middleware::authenticate(&req, config.as_ref()).await?;
    let actor = actor_of(&req);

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
    let content = body.content.clone().unwrap_or_default();
    // summary 为空时从正文自动提取，保证列表项始终有描述（MCP/网页新建统一兜底）
    let summary = match body.summary.clone() {
        Some(s) if !s.trim().is_empty() => s,
        _ => scanner::extract_summary(&content, 100),
    };
    let status = body.status.clone().unwrap_or_else(|| "draft".to_string());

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
    service::record_audit(&pool, &doc.slug, &doc.title, "create", &actor, Some(doc.version), None).await?;

    Ok(HttpResponse::Created().json(doc))
}

/// DELETE /api/docs/{slug} (auth required) —— 软删除
pub async fn delete_doc(
    req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;
    let actor = actor_of(&req);

    let slug = path.into_inner();
    service::delete_doc(&pool, &slug, &actor).await?;

    Ok(HttpResponse::Ok().json(serde_json::json!({ "deleted": slug })))
}

/// GET /api/docs/recycle-bin (auth required)
pub async fn list_deleted_docs(
    req: HttpRequest,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let docs = service::list_deleted_docs(&pool).await?;
    let summaries: Vec<DocSummary> = docs.into_iter().map(DocSummary::from).collect();
    Ok(HttpResponse::Ok().json(summaries))
}

/// GET /api/docs/{slug}/deleted (auth required) —— 回收站文档预览
///
/// 普通详情接口过滤软删文档，回收站预览需要专用读取端点返回完整内容。
pub async fn get_deleted_doc(
    req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let slug = path.into_inner();
    let doc = service::get_deleted_doc_by_slug(&pool, &slug).await?;
    Ok(HttpResponse::Ok().json(doc))
}

/// /api/docs/{slug}/restore (auth required) —— 从回收站还原
pub async fn restore_doc(
    req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;
    let actor = actor_of(&req);

    let slug = path.into_inner();
    let doc = service::restore_doc(&pool, &slug, &actor).await?;
    Ok(HttpResponse::Ok().json(doc))
}

/// /api/docs/{slug}/purge (auth required) —— 物理删除
pub async fn purge_doc(
    req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let slug = path.into_inner();
    service::purge_doc(&pool, &slug).await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "purged": slug })))
}

/// POST /api/docs/batch/purge (auth required) —— 批量物理删除
pub async fn batch_purge_docs(
    req: HttpRequest,
    body: web::Json<PurgeRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let slugs: Vec<&str> = body.slugs.iter().map(|s| s.as_str()).collect();
    let count = service::batch_purge_docs(&pool, &slugs).await?;
    Ok(HttpResponse::Ok().json(serde_json::json!({ "purged": count })))
}

/// GET /api/docs/{slug}/versions (auth required)
pub async fn list_versions(
    req: HttpRequest,
    path: web::Path<String>,
    query: web::Query<serde_json::Value>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let slug = path.into_inner();
    let limit = query.get("limit").and_then(|v| v.as_i64());
    let versions = service::list_versions(&pool, &slug, limit).await?;
    Ok(HttpResponse::Ok().json(versions))
}

/// GET /api/docs/{slug}/versions/{version} (auth required) —— 版本快照预览
///
/// 返回指定版本完整快照（含 content），供操作日志查看与回滚前预览。
pub async fn get_version(
    req: HttpRequest,
    path: web::Path<(String, i32)>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let (slug, version) = path.into_inner();
    let detail = service::get_version_detail(&pool, &slug, version).await?;
    Ok(HttpResponse::Ok().json(detail))
}

/// POST /api/docs/{slug}/rollback (auth required)
pub async fn rollback(
    req: HttpRequest,
    path: web::Path<String>,
    body: web::Json<RollbackRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;
    let actor = actor_of(&req);

    let slug = path.into_inner();
    let target_version = body.target_version;

    // 从目标版本读取元数据，回滚时用目标版本覆盖
    let (title, category, summary, tags, status) =
        service::get_version_meta(&pool, &slug, target_version).await?;

    let updated = service::rollback_to_version(
        &pool,
        &slug,
        target_version,
        &actor,
        &title,
        &category,
        &summary,
        &tags,
        &status,
    )
    .await?;

    Ok(HttpResponse::Ok().json(updated))
}

/// GET /api/audit-logs?slug=&limit=&offset= (auth required)
///
/// 审计日志属于管理面数据，必须鉴权，否则会泄露操作者与操作内容。
pub async fn list_audit_logs(
    req: HttpRequest,
    query: web::Query<AuditLogQuery>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let logs = service::list_audit_logs(
        &pool,
        query.slug.as_deref(),
        query.limit.unwrap_or(50),
        query.offset.unwrap_or(0),
    )
    .await?;
    Ok(HttpResponse::Ok().json(logs))
}

/// PUT /api/docs/{slug} (auth required)
pub async fn update_doc(
    req: HttpRequest,
    path: web::Path<String>,
    body: web::Json<UpdateDocRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;
    let actor = actor_of(&req);

    let slug = path.into_inner();

    // 先读出原 doc 用于字段合并
    let existing = service::get_doc_by_slug(&pool, &slug).await?;

    // 保存更新前快照（版本 = 当前 version）
    service::save_version_snapshot(&pool, &existing, &actor).await?;

    let title = body.title.as_deref().unwrap_or(&existing.title);
    let category = body.category.as_deref().unwrap_or(&existing.category);
    let date = body.date.as_deref().unwrap_or(&existing.date);
    let status = body.status.as_deref().unwrap_or(&existing.status);
    let tags = body.tags.as_deref().unwrap_or(&existing.tags);
    let content = body.content.as_deref().unwrap_or(&existing.content);

    // summary 优先级：显式非空 summary > 更新了正文则从新正文提取 > 沿用原摘要
    let extracted;
    let summary: &str = match body.summary.as_deref() {
        Some(s) if !s.trim().is_empty() => s,
        _ if body.content.is_some() => {
            extracted = scanner::extract_summary(content, 100);
            &extracted
        }
        _ => &existing.summary,
    };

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

    // 审计 + 清理旧版本
    service::record_audit(&pool, &slug, &updated.title, "update", &actor, Some(updated.version), None).await?;
    service::cleanup_old_versions(&pool, &slug, config.max_doc_versions).await?;

    Ok(HttpResponse::Ok().json(updated))
}

/// GET /api/docs/{slug}/raw
///
/// 单篇导出：返回原始 markdown 文件内容（frontmatter + body），
/// 浏览器直接下载，文件名为 slug 末段 + .md
pub async fn get_doc_raw(
    req: HttpRequest,
    path: web::Path<String>,
    pool: web::Data<PgPool>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    if req.headers().contains_key("X-MCP-Delegation"){middleware::authenticate(&req,config.as_ref()).await?;}else{middleware::touch_api_key_if_present(&req,config.as_ref());}
    let slug = path.into_inner();
    let doc = service::get_doc_by_slug(&pool, &slug).await?;
    let md = scanner::build_markdown_from_doc(&doc);

    // 文件名：取 slug 末段，避免路径分隔符
    let filename = slug
        .rsplit('/')
        .next()
        .unwrap_or("document")
        .to_string();

    // inline：浏览器/外部软件直接读取原文而非触发下载（attachment 会强制下载）
    Ok(HttpResponse::Ok()
        .content_type("text/markdown; charset=utf-8")
        .insert_header(("Content-Disposition", format!("inline; filename=\"{}.md\"", filename)))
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
