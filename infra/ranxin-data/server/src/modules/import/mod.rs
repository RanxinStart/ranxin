pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};
use crate::AppState;

/// 导入任务路由
///
/// 挂载于 `/api/imports`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/upload", post(handler::upload_chunk))
        .route("/", post(handler::create_import))
        .route("/{id}", get(handler::get_import))
}
