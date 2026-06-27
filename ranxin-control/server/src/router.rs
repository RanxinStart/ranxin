use axum::{routing::get, Router};

use crate::state::AppState;

/// 应用顶层路由注册
///
/// `/api` 前缀下的业务路由由 modules::api_routes() 提供。
/// `/api/health` 提供健康检查入口，供 docker-compose healthcheck 使用。
pub fn app_routes() -> Router<AppState> {
    Router::new()
        .route("/api/health", get(health))
        .nest("/api", crate::modules::api_routes())
}

/// 健康检查处理器
async fn health() -> &'static str {
    "ok"
}
