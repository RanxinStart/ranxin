pub mod handler;
pub mod model;
pub mod service;
#[cfg(test)]
mod tests;

use crate::state::AppState;
use axum::{
    routing::{get, post},
    Router,
};

pub fn public_routes() -> Router<AppState> {
    Router::new()
        .route(
            "/.well-known/oauth-authorization-server",
            get(handler::metadata),
        )
        .route("/oauth/authorize", get(handler::authorize))
        .route("/oauth/register", post(handler::register))
        .route("/oauth/token", post(handler::token))
        .route("/oauth/revoke", post(handler::revoke_token))
        .route("/oauth/introspect", post(handler::introspect))
        .route(
            "/oauth/consent",
            get(handler::consent).post(handler::decide),
        )
        .layer(axum::extract::DefaultBodyLimit::max(64 * 1024))
        .layer(
            tower_http::cors::CorsLayer::new()
                .allow_origin(tower_http::cors::Any)
                .allow_methods([axum::http::Method::GET, axum::http::Method::POST])
                .allow_headers([
                    axum::http::header::CONTENT_TYPE,
                    axum::http::header::AUTHORIZATION,
                ]),
        )
}

pub fn management_routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::grants))
        .route("/resources", get(handler::resources))
        .route("/{id}/revoke", post(handler::revoke_grant))
}
