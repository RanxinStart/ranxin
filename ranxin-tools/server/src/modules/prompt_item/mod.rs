pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};
use crate::modules::{generation_run, prompt_version};
use crate::AppState;

/// Prompt Item 路由
///
/// 挂载于 `/api/prompt-items`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_prompt_items).post(handler::create_prompt_item))
        .route("/{id}", get(handler::get_prompt_item).put(handler::update_prompt_item).delete(handler::delete_prompt_item))
        .route("/{id}/fork", post(handler::fork_prompt_item))
        .route("/{id}/upload-url", post(handler::generate_upload_url))
        .nest("/{id}/versions", prompt_version::routes())
        .nest("/{id}/runs", generation_run::routes())
}
