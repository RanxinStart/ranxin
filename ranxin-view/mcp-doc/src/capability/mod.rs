pub mod handler;
pub mod sign;

pub use handler::CapabilityState;
pub use sign::Verifier;

use axum::{
    routing::{get, post},
    Router,
};

pub fn routes() -> Router<CapabilityState> {
    Router::new()
        .route("/api/capability", get(handler::index))
        .route("/api/capability/{name}", post(handler::call))
}
