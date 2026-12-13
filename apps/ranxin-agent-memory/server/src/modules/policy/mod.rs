pub mod handler;
pub mod model;
pub mod service;

pub fn routes() -> axum::Router<crate::state::AppState> {
    axum::Router::new().route("/policies", axum::routing::get(handler::list))
}
