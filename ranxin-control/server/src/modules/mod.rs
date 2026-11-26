use axum::{middleware, Router};

use crate::state::AppState;

pub mod api_key;
pub mod audit;
pub mod auth;
pub mod capability;
pub mod config;
pub mod dashboard;
pub mod discovery;
pub mod file_center;
pub mod git;
pub mod lifecycle;
pub mod login_log;
pub mod mcp;
pub mod oauth;
pub mod project;
pub mod user;

/// 聚合所有需要鉴权的业务 API 路由
///
/// 所有路由统一挂载到 `/api` 前缀下。
/// 鉴权中间件统一施加到本路由，登录/健康检查除外。
pub fn api_routes(state: AppState) -> Router<AppState> {
    Router::new()
        .nest("/projects", project::routes())
        .nest("/config", config::routes())
        .nest("/lifecycle", lifecycle::routes())
        .nest("/audit", audit::routes())
        .nest("/dashboard", dashboard::routes())
        .nest("/discovery", discovery::routes())
        .nest("/files", file_center::management_routes())
        .nest("/git", git::routes())
        .nest("/users", user::routes())
        .nest("/api-keys", api_key::management_routes())
        .nest("/login-logs", login_log::routes())
        .nest("/oauth/grants", oauth::management_routes())
        .nest("/mcp", mcp::routes())
        .nest("/capability/signers", capability::management_routes())
        .layer(middleware::from_fn_with_state(
            state,
            auth::middleware::auth_middleware,
        ))
}
