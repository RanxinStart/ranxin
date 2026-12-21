pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, put},
    Router,
};
use crate::AppState;

/// 备忘录路由
///
/// 挂载于 `/api/memos`
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_memos).post(handler::create_memo))
        .route("/{id}", put(handler::update_memo).delete(handler::delete_memo))
}
