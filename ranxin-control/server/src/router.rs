use axum::{
    routing::{get, post},
    Router,
};

use crate::state::AppState;

/// 应用顶层路由注册
///
/// `/api` 前缀下的业务路由由 modules::api_routes() 提供。
/// `/api/health` 与 `/api/auth/*` 公开访问，其余接口需要登录。
pub fn app_routes(state: AppState) -> Router<AppState> {
    Router::new()
        .merge(crate::modules::file_center::internal_routes())
        .merge(crate::modules::oauth::public_routes())
        .merge(crate::modules::mcp::public_routes())
        .nest(
            "/api/signers/allowed",
            crate::modules::signers::public_routes(),
        )
        .route(
            "/api/signers/register",
            post(crate::modules::signers::handler::register),
        )
        .route("/api/health", get(health))
        .nest("/api/auth", crate::modules::auth::routes())
        .nest(
            "/api/api-keys/verify",
            crate::modules::api_key::verify_route(),
        )
        .nest("/api", crate::modules::api_routes(state))
}

/// 健康检查处理器
async fn health() -> &'static str {
    "ok"
}
