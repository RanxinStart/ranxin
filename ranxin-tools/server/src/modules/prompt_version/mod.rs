pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, put},
    Router,
};
use crate::AppState;

/// Prompt Version 路由
///
/// 挂载于 `/api/prompt-items/{item_id}/versions`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_versions).post(handler::create_version))
        .route("/{vid}", put(handler::update_version).delete(handler::delete_version))
}
