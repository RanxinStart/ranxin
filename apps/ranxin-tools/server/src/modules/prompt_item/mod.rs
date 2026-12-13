pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::post,
    Router,
};
use crate::AppState;

/// Prompt Item 路由
///
/// 挂载于 `/api/prompt-items`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", axum::routing::get(handler::list_prompt_items).post(handler::create_prompt_item))
        .route("/results", axum::routing::get(handler::list_results))
        .route("/{id}", axum::routing::get(handler::get_prompt_item).put(handler::update_prompt_item).delete(handler::delete_prompt_item))
        .route("/{id}/fork", post(handler::fork_prompt_item))
        .route("/{id}/results", post(handler::create_result))
        .route("/{id}/results/{rid}", axum::routing::put(handler::update_result).delete(handler::delete_result))
        .route("/{id}/images", post(handler::add_images))
        .route("/{id}/images/reorder", axum::routing::put(handler::reorder_images))
        .route("/{id}/images/{image_id}", axum::routing::delete(handler::delete_image))
}
