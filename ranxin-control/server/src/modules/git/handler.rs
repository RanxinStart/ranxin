use axum::{extract::State, response::IntoResponse, routing::{get, post}, Json, Router};
use serde_json::json;

use crate::{extractors::AuditContext, state::AppState};

use super::service;

/// Git 分支管理路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/status", get(repo_status))
        .route("/pull", post(pull_repo))
}

async fn repo_status(State(state): State<AppState>) -> impl IntoResponse {
    match service::repo_status().await {
        Ok(status) => Json(json!({ "success": true, "data": status })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn pull_repo(State(state): State<AppState>, ctx: AuditContext) -> impl IntoResponse {
    match service::pull_repo().await {
        Ok(result) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "git_pull",
                "git_repo",
                "monorepo",
                Some(&result.before),
                Some(&result.after),
                &ctx,
                true,
                Some(result.output.clone()),
            )
            .await;
            Json(json!({ "success": true, "data": result })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "git_pull",
                "git_repo",
                "monorepo",
                None::<&serde_json::Value>,
                None::<&serde_json::Value>,
                &ctx,
                false,
                Some(e.to_string()),
            )
            .await;
            e.into_response()
        }
    }
}
