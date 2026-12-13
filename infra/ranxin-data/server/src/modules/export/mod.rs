pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};
use crate::AppState;

/// 导出任务路由
///
/// 挂载于 `/api/exports`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", post(handler::create_export).get(handler::list_exports))
        .route("/{id}", get(handler::get_export))
        .route("/{id}/download", get(handler::download_export))
}
