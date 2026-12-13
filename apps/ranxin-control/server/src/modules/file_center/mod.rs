mod handler;
mod model;
mod service;
#[cfg(test)]
mod tests;

use crate::state::AppState;
use axum::{
    extract::DefaultBodyLimit,
    routing::{get, post},
    Router,
};

pub fn management_routes() -> Router<AppState> {
    Router::new().route("/", get(handler::list))
}

pub fn internal_routes() -> Router<AppState> {
    Router::new()
        .route("/internal/files/{project}", post(handler::upload))
        .route("/internal/files/{project}/{id}", get(handler::download))
        .layer(DefaultBodyLimit::max(service::MAX_BYTES))
}
