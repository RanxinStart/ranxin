pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, put},
    Router,
};
use crate::AppState;

/// 图片标签路由
///
/// 挂载于 `/api/prompt-tags`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_tags).post(handler::create_tag))
        .route("/{id}", put(handler::update_tag).delete(handler::delete_tag))
        .route("/images/{image_id}/tags", put(handler::set_image_tags))
}
