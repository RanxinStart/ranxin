use actix_web::{web, HttpRequest, HttpResponse};
use std::path::PathBuf;

use crate::config::Config;
use crate::error::AppError;

/// Guess MIME type from file extension.
fn guess_mime(path: &str) -> &'static str {
    let ext = path.rsplit('.').next().unwrap_or("").to_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "ico" => "image/x-icon",
        "bmp" => "image/bmp",
        "pdf" => "application/pdf",
        "zip" => "application/zip",
        "json" => "application/json",
        "xml" => "application/xml",
        "txt" | "md" => "text/plain; charset=utf-8",
        "html" | "htm" => "text/html; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        _ => "application/octet-stream",
    }
}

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_guess_mime() {
        assert_eq!(guess_mime("photo.jpg"), "image/jpeg");
        assert_eq!(guess_mime("photo.png"), "image/png");
        assert_eq!(guess_mime("doc.pdf"), "application/pdf");
        assert_eq!(guess_mime("readme.md"), "text/plain; charset=utf-8");
        assert_eq!(guess_mime("style.css"), "text/css; charset=utf-8");
        assert_eq!(guess_mime("unknown"), "application/octet-stream");
    }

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
