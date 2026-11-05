pub mod format;
pub mod handler;
pub mod model;
pub mod placeholder;
pub mod public;
pub mod service;
pub mod token;

use axum::Router;

use crate::AppState;

/// 管理端路由（挂载于 `/api/cfg`，受统一登录保护）
pub fn admin_routes() -> Router<AppState> {
    handler::admin_routes()
}

/// 公开输出路由（挂载于 `/cfg`，仅 token 鉴权）
pub fn public_routes() -> Router<AppState> {
    public::public_routes()
}
