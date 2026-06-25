use actix_web::{web, HttpRequest, HttpResponse};
use std::sync::Mutex;

use rusqlite::Connection;

use crate::auth::middleware;
use crate::config::Config;
use crate::error::AppError;
use crate::models::category::CreateCategoryRequest;
use crate::services::doc_service;

/// GET /api/categories
pub async fn list_categories(
    db: web::Data<Mutex<Connection>>,
) -> Result<HttpResponse, AppError> {
    let cats = doc_service::list_categories(&db)?;
    Ok(HttpResponse::Ok().json(cats))
}

/// POST /api/categories (auth required)
pub async fn create_category(
    req: HttpRequest,
    body: web::Json<CreateCategoryRequest>,
    config: web::Data<Config>,
    db: web::Data<Mutex<Connection>>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, &config.jwt_secret)?;

    // Input validation
    let slug = body.slug.trim();
    let title = body.title.trim();
    if slug.is_empty() {
        return Err(AppError::BadRequest("slug cannot be empty".to_string()));
    }
    if title.is_empty() {
        return Err(AppError::BadRequest("title cannot be empty".to_string()));
    }

    let dir_path = std::path::Path::new(&config.docs_dir).join(slug);
    std::fs::create_dir_all(&dir_path)?;

    let icon = body.icon.as_deref().unwrap_or("📁");
    let description = body.description.as_deref().unwrap_or("");

    let index_content = format!(
        "---\ntitle: {}\nicon: {}\ndescription: {}\n---\n",
        title, icon, description
    );

    let index_path = dir_path.join("_index.md");
    if index_path.exists() {
        return Err(AppError::BadRequest(format!(
            "Category '{}' already exists",
            slug
        )));
    }
    std::fs::write(&index_path, index_content)?;

    // Sync to DB so the new category is immediately queryable
    doc_service::sync_to_db(&db, &config.docs_dir)?;

    Ok(HttpResponse::Created().json(serde_json::json!({
        "slug": slug,
        "title": title,
        "icon": icon,
        "description": description
    })))
}
