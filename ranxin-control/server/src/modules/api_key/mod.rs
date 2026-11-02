pub mod handler;
pub mod model;
pub mod policy;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};

use crate::state::AppState;

/// 受鉴权保护的 API Key 管理路由（挂在 /api/api-keys 下，由 auth_middleware 保护）
///
/// 提供 create / list / revoke / reveal（明文回显）四个接口。
pub fn management_routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list).post(handler::create))
        .route("/root", get(handler::get_root))
        .route("/root/rotate", post(handler::rotate_root))
        .route("/{id}/revoke", post(handler::revoke))
        .route("/{id}/rotate", post(handler::rotate))
        .route("/{id}/key", get(handler::reveal))
}

/// 公开的 API Key 校验路由（不再经过 auth_middleware，供 MCP 等服务调用）
///
/// 挂载点为 `/api/api-keys/verify`，内部使用空路径 `/` 承载 POST 处理器。
pub fn verify_route() -> Router<AppState> {
    Router::new().route("/", post(handler::verify))
}
