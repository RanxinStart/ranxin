pub mod governance;
pub mod handler;
pub mod model;
pub mod security;
pub mod service;

#[cfg(test)]
pub(crate) mod tests;

use crate::state::AppState;
use axum::{
    routing::{get, post, put},
    Router,
};

/// Management metadata only; this router does not expose an MCP execution endpoint.
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/services", get(handler::list).post(handler::create))
        .route(
            "/services/{id}",
            get(handler::get)
                .put(handler::update)
                .delete(handler::unregister),
        )
        .route("/tools", get(handler::tools))
        .route("/connection-targets", get(handler::connection_targets))
        .route("/services/{id}/sync", post(governance::sync))
        .route(
            "/services/{id}/sync-config",
            put(governance::configure_sync),
        )
        .route("/tools/{id}/policy", put(governance::update_tool))
        .route(
            "/profiles",
            get(governance::list_profiles).post(governance::create_profile),
        )
        .route(
            "/profiles/{id}",
            put(governance::update_profile).delete(governance::delete_profile),
        )
        .route("/jobs", get(governance::jobs))
        .route("/calls", get(governance::calls))
}
pub fn public_routes() -> Router<AppState> {
    Router::new()
        .route("/api/mcp/authorize", post(governance::authorize))
        .route("/api/mcp/backend/verify", post(governance::backend_verify))
        .route("/internal/mcp/info", get(governance::runtime_info))
        .route("/internal/mcp/jobs/claim", post(governance::claim))
        .route(
            "/internal/mcp/jobs/{id}/snapshot",
            post(governance::snapshot),
        )
        .route("/internal/mcp/plan", post(governance::plan))
        .route(
            "/internal/mcp/calls/{id}/complete",
            post(governance::complete),
        )
        .layer(axum::extract::DefaultBodyLimit::max(8 * 1024 * 1024))
}
