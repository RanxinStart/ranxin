use axum::Router;

use crate::state::AppState;

pub mod audit;
pub mod config;
pub mod dashboard;
pub mod discovery;
pub mod git;
pub mod lifecycle;
pub mod project;

/// 聚合所有模块的 API 路由
///
/// 所有路由统一挂载到 `/api` 前缀下。
pub fn api_routes() -> Router<AppState> {
    Router::new()
        .nest("/projects", project::routes())
        .nest("/config", config::routes())
        .nest("/lifecycle", lifecycle::routes())
        .nest("/audit", audit::routes())
        .nest("/dashboard", dashboard::routes())
        .nest("/discovery", discovery::routes())
        .nest("/git", git::routes())
}
