use axum::Router;

use crate::state::AppState;

pub mod handler;
pub mod model;
pub mod service;

/// 注册自动发现模块路由
pub fn routes() -> Router<AppState> {
    handler::routes()
}
