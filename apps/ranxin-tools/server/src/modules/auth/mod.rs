pub mod handler;
pub mod middleware;
pub mod model;

use axum::Router;

use crate::AppState;

/// 鉴权模块路由（login 等端点，本身不经过鉴权中间件）
pub fn routes() -> Router<AppState> {
    handler::routes()
}
