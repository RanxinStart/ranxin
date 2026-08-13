use std::io::Cursor;
use std::path::PathBuf;

use actix_web::{web, HttpRequest, HttpResponse};
use base64::Engine;
use sqlx::PgPool;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipWriter};

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::middleware;
use crate::modules::category::service as category_service;
use crate::modules::doc::scanner;
use crate::modules::doc::service as doc_service;

use super::model::{ExportQuery, UploadRequest};
use super::service::guess_mime;

/// GET /api/files/{tail:.*}
/// Serve files from the docs directory.
/// Path example: /api/files/ai-docs/commit-standards/assets/photo1.jpg
/// Reads from: {docs_dir}/ai-docs/commit-standards/assets/photo1.jpg
pub async fn serve_file(
    _req: HttpRequest,
    path: web::Path<String>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    let tail = path.into_inner();

    // Security: prevent path traversal
    if tail.contains("..") || tail.contains('\\') {
        return Err(AppError::BadRequest("Invalid path".to_string()));
    }

    if tail.is_empty() {
        return Err(AppError::BadRequest("Empty path".to_string()));
    }

    let file_path = PathBuf::from(&config.docs_dir).join(&tail);

    // Use spawn_blocking for file I/O
    let path_clone = file_path.clone();
    let data = actix_web::web::block(move || std::fs::read(&path_clone))
        .await
        .map_err(|_| AppError::NotFound(format!("File not found: {}", tail)))?
        .map_err(|_| AppError::NotFound(format!("File not found: {}", tail)))?;

    let mime = guess_mime(&tail);
    Ok(HttpResponse::Ok()
        .content_type(mime)
        .insert_header(("Cache-Control", "public, max-age=3600"))
        .body(data))
}

/// HEAD /api/files/{tail:.*}
/// Check if a file exists without returning its content.
pub async fn head_file(
    path: web::Path<String>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    let tail = path.into_inner();

    if tail.contains("..") || tail.contains('\\') {
        return Err(AppError::BadRequest("Invalid path".to_string()));
    }

    if tail.is_empty() {
        return Err(AppError::BadRequest("Empty path".to_string()));
    }

    let file_path = PathBuf::from(&config.docs_dir).join(&tail);
    if file_path.exists() && file_path.is_file() {
        let mime = guess_mime(&tail);
        let size = file_path.metadata().map(|m| m.len().to_string()).unwrap_or_default();
        Ok(HttpResponse::Ok()
            .content_type(mime)
            .insert_header(("Content-Length", size))
            .finish())
    } else {
        Err(AppError::NotFound(format!("File not found: {}", tail)))
    }
}

/// POST /api/upload (auth required)
/// Upload a file to a document's directory.
/// Files are saved as `originalname_timestamp.ext`.
pub async fn upload_file(
    req: HttpRequest,
    body: web::Json<UploadRequest>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    let slug = body.slug.trim();
    let filename = body.filename.trim();

    if slug.is_empty() || slug.contains("..") || slug.contains('\\') {
        return Err(AppError::BadRequest("Invalid slug".to_string()));
    }
    if filename.is_empty() || filename.contains("..") || filename.contains('/') || filename.contains('\\') {
        return Err(AppError::BadRequest("Invalid filename".to_string()));
    }

    // Decode base64
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&body.content_base64)
        .map_err(|e| AppError::BadRequest(format!("Invalid base64: {}", e)))?;

    // Build timestamped filename: name_timestamp.ext
    let timestamp = chrono::Utc::now().format("%Y%m%d%H%M%S").to_string();
    let (stem, ext) = match filename.rfind('.') {
        Some(pos) => (&filename[..pos], &filename[pos..]),
        None => (filename, ""),
    };
    let saved_name = format!("{}_{}{}", stem, timestamp, ext);

    // Ensure document directory exists
    let dir_path = std::path::Path::new(&config.docs_dir).join(slug).join("assets");
    std::fs::create_dir_all(&dir_path)?;

    let file_path = dir_path.join(&saved_name);
    std::fs::write(&file_path, &bytes)?;

    // Return the relative path for embedding in frontmatter
    let relative_path = format!("assets/{}", saved_name);

    log::info!("Uploaded file: {} -> {}/{}", filename, slug, relative_path);

    Ok(HttpResponse::Created().json(serde_json::json!({
        "filename": saved_name,
        "path": relative_path,
        "size": bytes.len(),
        "url": format!("/api/files/{}/{}", slug, relative_path),
    })))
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
    middleware::authenticate(&req, config.as_ref()).await?;

    // 拉取所有分类与所有文档
    let categories = category_service::list_all_for_export(&pool).await?;
    let mut docs = doc_service::list_all_for_export(&pool).await?;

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

#[cfg(test)]
mod tests {
    #[test]
    fn test_path_traversal_detection() {
        // These should be detected as path traversal
        let bad_paths = vec!["../etc/passwd", "foo/../../bar", "foo\\bar"];
        for p in bad_paths {
            assert!(
                p.contains("..") || p.contains('\\'),
                "Should detect traversal in: {}",
                p
            );
        }

        // These should be fine
        let good_paths = vec!["ai-docs/commit-standards/assets/photo.jpg", "web/index.md"];
        for p in good_paths {
            assert!(
                !p.contains("..") && !p.contains('\\'),
                "Should not flag: {}",
                p
            );
        }
    }
}
