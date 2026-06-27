pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::post,
    Router,
};
use crate::AppState;

/// SQL 终端路由
///
/// 挂载于 `/api/query`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{asset_id}", post(handler::execute_query))
}
