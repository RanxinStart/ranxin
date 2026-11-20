pub(super) mod handler;
mod model;
mod review;
pub(super) mod service;
pub(super) mod storage;

use crate::state::AppState;
use axum::{
    extract::DefaultBodyLimit,
    routing::{get, post},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::catalog))
        .route("/catalog/tags", get(handler::tag_catalog))
        .route("/revisions", get(handler::revisions))
        .route("/revisions/{id}/download", get(handler::preview))
        .route("/revisions/{id}/review", post(handler::review))
        .route("/revisions/{id}/publish", post(handler::publish))
        .route("/drafts/{version}", post(handler::upload))
        .route("/{name}", get(handler::resolve))
        .route("/{name}/versions", get(handler::history))
        .route(
            "/{name}/versions/{version}/download",
            get(handler::download),
        )
        .route(
            "/{name}/versions/{version}/activate",
            post(handler::activate),
        )
        .layer(DefaultBodyLimit::max(
            ranxin_skill::package::MAX_PACKAGE + 256 * 1024,
        ))
}
