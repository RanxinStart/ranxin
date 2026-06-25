use actix_web::{web, HttpRequest, HttpResponse};
use base64::Engine;
use serde::Deserialize;
use std::path::Path;

use crate::auth::middleware;
use crate::config::Config;
use crate::error::AppError;

#[derive(Deserialize)]
pub struct UploadRequest {
    /// Document slug, e.g. "ai-docs/my-article"
    pub slug: String,
    /// Original filename, e.g. "photo.jpg"
    pub filename: String,
    /// Base64-encoded file content
    pub content_base64: String,
}

/// POST /api/upload (auth required)
/// Upload a file to a document's directory.
/// Files are saved as `originalname_timestamp.ext`.
pub async fn upload_file(
    req: HttpRequest,
    body: web::Json<UploadRequest>,
    config: web::Data<Config>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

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
    let dir_path = Path::new(&config.docs_dir).join(slug).join("assets");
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
