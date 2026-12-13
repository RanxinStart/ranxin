pub mod handler;
pub mod model;
pub mod service;

use crate::state::AppState;
use axum::{
    routing::{delete, get, post},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/memories",
            get(handler::list)
                .post(handler::add)
                .delete(handler::delete_all),
        )
        .route("/memories/test", post(handler::add_direct))
        .route("/memories/search", get(handler::search))
        .route("/memories/philosophy", post(handler::philosophy))
        .route("/memories/decision", post(handler::decision))
        .route("/memories/episodic", post(handler::episodic))
        .route("/memories/{memory_id}/feedback", post(handler::feedback))
        .route("/memories/{memory_id}", delete(handler::delete))
}
