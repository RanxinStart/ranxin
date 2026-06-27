pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::get,
    Router,
};
use crate::AppState;

/// 审计日志路由
///
/// 挂载于 `/api/audits`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_audits))
}
