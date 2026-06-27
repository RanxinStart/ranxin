pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, put, delete},
    Router,
};
use crate::AppState;

/// 前置 Prompt 路由
///
/// 挂载于 `/api/pre-prompts`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_pre_prompts).post(handler::create_pre_prompt))
        .route("/{id}", put(handler::update_pre_prompt).delete(handler::delete_pre_prompt))
}
