pub mod handler;
pub mod middleware;
pub mod model;
pub mod rate_limiter;
pub mod service;

use axum::Router;

use crate::state::AppState;

/// 注册鉴权路由
pub fn routes() -> Router<AppState> {
    handler::routes()
}
