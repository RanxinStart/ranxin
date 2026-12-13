pub mod handler;
pub mod model;
pub mod service;

use axum::Router;

use crate::state::AppState;

/// 注册 Git 分支管理路由
pub fn routes() -> Router<AppState> {
    handler::routes()
}
