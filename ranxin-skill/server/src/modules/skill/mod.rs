pub(super) mod bundle;
pub(super) mod folder;
pub(super) mod handler;
pub(super) mod model;
pub(super) mod service;
mod settings;
pub(super) mod storage;

use crate::state::AppState;
use axum::{
    extract::DefaultBodyLimit,
    routing::{delete, get, post},
    Router,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::catalog))
        .route("/catalog/tags", get(handler::tag_catalog))
        .route("/catalog/folders", get(handler::folders))
        .route("/catalog/folders/{id}/description", axum::routing::put(handler::update_folder_description))
        .route("/{name}/tags", axum::routing::put(handler::update_skill_tags))
        .route("/catalog/archived", get(handler::archived))
        .route(
            "/settings/auto-publish",
            get(settings::get).put(settings::update),
        )
        .route(
            "/catalog/folders/{id}/bundle",
            get(bundle::export).post(bundle::import),
        )
        .route("/revisions", get(handler::revisions))
        .route("/revisions/{id}", delete(handler::delete_draft))
        .route("/revisions/{id}/download", get(handler::preview))
        .route("/revisions/{id}/publish", post(handler::publish))
        .route("/drafts/{version}", post(handler::upload))
        .route("/{name}", get(handler::resolve))
        .route(
            "/{name}/archive",
            axum::routing::put(handler::archive).delete(handler::restore),
        )
        .route("/{name}/versions", get(handler::history))
        .route("/{name}/versions/{version}/document", get(handler::document))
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
