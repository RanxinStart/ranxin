use crate::{
    modules::mcp::{
        handler::{dispatch, metadata},
        service::worker,
    },
    state::Runtime,
};
use axum::{
    routing::{any, get},
    Router,
};
pub fn app(
    control: String,
    key_file: String,
    issuer: String,
    client: reqwest::Client,
    collect: bool,
) -> Router {
    let s = Runtime {
        client,
        control,
        key_file,
        issuer,
        active: Default::default(),
    };
    if collect {
        tokio::spawn(worker(s.clone()));
    }
    Router::new()
        .route("/health", get(|| async { "ok" }))
        .route(
            "/.well-known/oauth-protected-resource/mcp/profiles/{profile}",
            get(metadata),
        )
        .route("/mcp/profiles/{profile}", any(dispatch))
        .with_state(s)
}
