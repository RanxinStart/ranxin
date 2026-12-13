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
        .route("/projects", get(handler::list).post(handler::create))
        .route("/projects/{project_name}", delete(handler::delete))
        .route(
            "/projects/{project_name}/documents",
            get(handler::documents).post(handler::upload),
        )
        .route(
            "/projects/{project_name}/documents/{doc_id}",
            get(handler::detail).delete(handler::delete_document),
        )
        .route("/projects/{project_name}/search", post(handler::search))
}
