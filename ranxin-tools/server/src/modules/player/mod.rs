pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, put},
    Router,
};
use crate::AppState;

/// DNF 玩家库路由
///
/// 挂载于 `/api/players`
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_players).post(handler::create_player))
        .route("/{id}", put(handler::update_player).delete(handler::delete_player))
}
