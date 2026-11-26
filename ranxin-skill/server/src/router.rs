use crate::{
    modules::{auth, skill},
    state::AppState,
};
#[cfg(test)]
mod mcp_tests;
#[cfg(test)]
mod tests;

use axum::{middleware, routing::get, Router};

pub fn routes(state: AppState) -> Router {
    Router::new()
        .route("/api/health", get(health))
        .merge(auth::routes())
        .nest("/api/skills", skill::routes())
        .layer(middleware::from_fn_with_state(
            state.clone(),
            auth::middleware::require_auth,
        ))
        .merge(crate::modules::capability::routes())
        .merge(crate::modules::mcp::routes())
        .with_state(state)
}

async fn health(
    axum::extract::State(state): axum::extract::State<AppState>,
) -> crate::error::Result<&'static str> {
    sqlx::query("SELECT archived_at FROM skills LIMIT 1")
        .execute(&state.pool)
        .await?;
    Ok("ok")
}
