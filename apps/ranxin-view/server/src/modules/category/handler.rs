use actix_web::{web, HttpRequest, HttpResponse};
use sqlx::PgPool;

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::middleware;
use crate::modules::category::model::CategoryEntry;
use crate::modules::category::model::CreateCategoryRequest;
use crate::modules::category::service;

/// GET /api/categories
pub async fn list_categories(pool: web::Data<PgPool>) -> Result<HttpResponse, AppError> {
    let cats = service::list_categories(&pool).await?;
    Ok(HttpResponse::Ok().json(cats))
}

/// POST /api/categories (auth required)
pub async fn create_category(
    req: HttpRequest,
    body: web::Json<CreateCategoryRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
    middleware::authenticate(&req, config.as_ref()).await?;

    // Input validation
    let slug = body.slug.trim();
    let title = body.title.trim();
    if slug.is_empty() {
        return Err(AppError::BadRequest("slug cannot be empty".to_string()));
    }
    if title.is_empty() {
        return Err(AppError::BadRequest("title cannot be empty".to_string()));
    }

    // 检查 slug 不重复
    let existing = service::list_categories(&pool).await?;
    if existing.iter().any(|c| c.slug == slug) {
        return Err(AppError::BadRequest(format!(
            "Category '{}' already exists",
            slug
        )));
    }

    let icon = body.icon.as_deref().unwrap_or("📁").to_string();
    let description = body.description.as_deref().unwrap_or("").to_string();
    let dir_path = format!("{}", slug);

    let cat = CategoryEntry {
        slug: slug.to_string(),
        title: title.to_string(),
        icon,
        description,
        dir_path,
        doc_count: 0,
    };

    service::create_category(&pool, &cat).await?;

    Ok(HttpResponse::Created().json(serde_json::json!({
        "slug": cat.slug,
        "title": cat.title,
        "icon": cat.icon,
        "description": cat.description
    })))
}
