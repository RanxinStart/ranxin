use std::io::Cursor;

use actix_web::{web, HttpRequest, HttpResponse};
use serde::Deserialize;
use sqlx::PgPool;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::auth::middleware;
use crate::config::Config;
use crate::error::AppError;
use crate::services::doc_service;
use crate::services::scanner;

#[derive(Deserialize)]
pub struct ExportQuery {
    /// 按分类过滤；不传则全量导出
    pub category: Option<String>,
    /// 按状态过滤（默认 published，传 `*` 表示全部）
    /// 简化：未传则不做状态过滤
    pub status: Option<String>,
}

/// GET /api/export/docs
///
/// 全量 zip 导出：把 DB 中所有文档（含正文）按原目录结构打包成 zip，
/// 浏览器直接下载。
///
/// zip 内部结构：
///   docs/<category-slug>/_index.md
///   docs/<doc-slug>/index.md
///
/// 与原 files/docs/ 目录字节级兼容（frontmatter + body 格式一致）。
pub async fn export_docs_zip(
    req: HttpRequest,
    query: web::Query<ExportQuery>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    // 拉取所有分类与所有文档
    let categories = doc_service::list_all_categories_for_export(&pool).await?;
    let mut docs = doc_service::list_all_docs_for_export(&pool).await?;

    // 应用过滤
    if let Some(cat) = &query.category {
        docs.retain(|d| &d.category == cat);
    }
    if let Some(st) = &query.status {
        if st != "*" {
            docs.retain(|d| &d.status == st);
        }
    }

    // 在内存中构建 zip（文档正文体积可控；超大文档库可改为流式）
    let mut buf = Cursor::new(Vec::with_capacity(1024 * 1024));
    {
        let mut zip = ZipWriter::new(&mut buf);
        let opts = SimpleFileOptions::default()
            .compression_method(CompressionMethod::Deflated)
            .unix_permissions(0o644);

        // 写入分类的 _index.md（仅保留与导出文档相关的分类）
        let exported_categories: std::collections::HashSet<&str> =
            docs.iter().map(|d| d.category.as_str()).collect();
        for cat in &categories {
            if !exported_categories.contains(cat.slug.as_str()) {
                continue;
            }
            let path = format!("docs/{}", scanner::category_zip_path(&cat.slug));
            zip.start_file(&path, opts)
                .map_err(|e| AppError::Internal(format!("zip start_file failed: {}", e)))?;
            let content = scanner::build_index_md(cat);
            std::io::Write::write_all(&mut zip, content.as_bytes())
                .map_err(|e| AppError::Internal(format!("zip write failed: {}", e)))?;
        }

        // 写入每篇文档
        for doc in &docs {
            let path = format!("docs/{}", scanner::doc_zip_path(&doc.slug));
            zip.start_file(&path, opts)
                .map_err(|e| AppError::Internal(format!("zip start_file failed: {}", e)))?;
            let content = scanner::build_markdown_from_doc(doc);
            std::io::Write::write_all(&mut zip, content.as_bytes())
                .map_err(|e| AppError::Internal(format!("zip write failed: {}", e)))?;
        }

        zip.finish()
            .map_err(|e| AppError::Internal(format!("zip finish failed: {}", e)))?;
    }

    let bytes = buf.into_inner();
    let filename = match (&query.category, &query.status) {
        (Some(c), Some(s)) => format!("ranxin-view_{}_{}.zip", c, s),
        (Some(c), None) => format!("ranxin-view_{}.zip", c),
        (None, Some(s)) => format!("ranxin-view_{}.zip", s),
        (None, None) => "ranxin-view-all.zip".to_string(),
    };

    log::info!(
        "Exported zip: {} ({} categories, {} docs, {} bytes)",
        filename,
        categories.len(),
        docs.len(),
        bytes.len()
    );

    Ok(HttpResponse::Ok()
        .content_type("application/zip")
        .insert_header(("Content-Disposition", format!("attachment; filename=\"{}\"", filename)))
        .body(bytes))
}
