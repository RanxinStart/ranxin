pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post, delete},
    Router,
};
use crate::AppState;

/// 场景管理路由
///
/// 挂载于 `/api/scenes`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_scenes).post(handler::create_scene))
        .route("/{id}", get(handler::get_scene).put(handler::update_scene).delete(handler::delete_scene))
        .route("/{id}/clone", post(handler::clone_scene))
        .route("/{id}/upload-url", post(handler::generate_upload_url))
        .route("/{id}/images", post(handler::register_image))
        .route("/{id}/images/{img_id}", delete(handler::delete_image))
        .route("/{id}/results", get(handler::list_results).post(handler::create_result))
        .route("/{id}/results/{rid}", get(handler::get_result).delete(handler::delete_result))
        .route("/{id}/results/{rid}/upload-url", post(handler::generate_result_upload_url))
        .route("/{id}/results/{rid}/images", post(handler::register_result_image))
}
