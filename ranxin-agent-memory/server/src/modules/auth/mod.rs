pub mod handler;
pub mod middleware;
pub mod model;
pub mod rate_limiter;
pub mod service;

use crate::state::AppState;
use axum::{routing::post, Router};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/auth/login", post(handler::login))
        .route("/auth/verify", post(handler::verify))
}
