mod handler;
mod sign;

use crate::state::AppState;
use axum::{
    extract::DefaultBodyLimit,
    routing::{get, post},
    Router,
};

pub use sign::Verifier;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/capability", get(handler::index))
        .route("/api/capability/skill", get(handler::skill))
        .route("/api/capability/skill/script", get(handler::skill_script))
        .route(
            "/api/capability/{name}",
            post(handler::call).layer(DefaultBodyLimit::max(
                ranxin_skill::package::MAX_PACKAGE + 256 * 1024,
            )),
        )
}
