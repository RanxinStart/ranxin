use axum::{
    extract::{Path, Query, State},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

use crate::{extractors::AuditContext, state::AppState};

use super::service;

/// 配置模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/preview", get(preview_config))
        .route("/generate", post(generate_config))
        .route("/apply", post(apply_config))
        .route("/versions", get(list_versions))
        .route("/rollback/{id}", post(rollback_config))
}

async fn preview_config(State(state): State<AppState>) -> impl IntoResponse {
    match service::preview_config(&state.pool, &state.config).await {
        Ok(preview) => Json(json!({ "success": true, "data": preview })).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Debug, Deserialize)]
pub struct GenerateRequest {
    applied_by: Option<String>,
}

async fn generate_config(
    State(state): State<AppState>,
    ctx: AuditContext,
    Json(req): Json<GenerateRequest>,
) -> impl IntoResponse {
    match service::save_config_version(&state.pool, &state.config, req.applied_by).await {
        Ok(version) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "generate_config",
                "config_version",
                &version.id.to_string(),
                None::<&serde_json::Value>,
                Some(&version),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": version })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "generate_config",
                "config_version",
                "",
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

#[derive(Debug, Deserialize)]
pub struct ApplyRequest {
    applied_by: Option<String>,
}

async fn apply_config(
    State(state): State<AppState>,
    ctx: AuditContext,
    Json(req): Json<ApplyRequest>,
) -> impl IntoResponse {
    match service::apply_config(&state.pool, &state.config, req.applied_by).await {
        Ok(version) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "apply_config",
                "config_version",
                &version.id.to_string(),
                None::<&serde_json::Value>,
                Some(&version),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": version })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "apply_config",
                "config_version",
                "",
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

#[derive(Debug, Deserialize)]
pub struct VersionListQuery {
    #[serde(default = "default_limit")]
    limit: i64,
}

fn default_limit() -> i64 {
    50
}

async fn list_versions(
    State(state): State<AppState>,
    Query(query): Query<VersionListQuery>,
) -> impl IntoResponse {
    match service::list_versions(&state.pool, query.limit).await {
        Ok(versions) => Json(json!({ "success": true, "data": versions })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn rollback_config(
    State(state): State<AppState>,
    ctx: AuditContext,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    match service::rollback_config(&state.pool, &state.config, id).await {
        Ok(version) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "rollback_config",
                "config_version",
                &id.to_string(),
                None::<&serde_json::Value>,
                Some(&version),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": version })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "rollback_config",
                "config_version",
                &id.to_string(),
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
