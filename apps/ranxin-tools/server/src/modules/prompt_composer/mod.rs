pub mod handler;
pub mod model;
pub mod service;

use axum::{routing::get, Router};

use crate::AppState;

/// 提示词构建台工作区路由
///
/// 挂载于 `/api/prompt-composer`，使用 db_ranxin_tools 作为唯一事实来源。
pub fn routes() -> Router<AppState> {
    Router::new().route("/workspace", get(handler::get_workspace).put(handler::save_workspace))
}
