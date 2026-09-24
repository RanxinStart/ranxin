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

/// 生命周期模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{project_id}/start", post(start_project))
        .route("/{project_id}/stop", post(stop_project))
        .route("/{project_id}/restart", post(restart_project))
        .route("/{project_id}/build", post(build_project))
        .route("/{project_id}/health", post(health_check_project))
        .route("/{project_id}/events", get(list_events))
}

#[derive(Debug, Deserialize)]
pub struct ActionRequest {
    triggered_by: Option<String>,
}

async fn start_project(
    State(state): State<AppState>,
    ctx: AuditContext,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::start_project(&state.pool, &state.config, &state.config_apply_lock, project_id, req.triggered_by).await {
        Ok(event) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_start",
                "project",
                &project_id.to_string(),
                None::<&serde_json::Value>,
                Some(&event),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": event })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_start",
                "project",
                &project_id.to_string(),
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

async fn stop_project(
    State(state): State<AppState>,
    ctx: AuditContext,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::stop_project(&state.pool, &state.config, &state.config_apply_lock, project_id, req.triggered_by).await {
        Ok(event) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_stop",
                "project",
                &project_id.to_string(),
                None::<&serde_json::Value>,
                Some(&event),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": event })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_stop",
                "project",
                &project_id.to_string(),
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

async fn restart_project(
    State(state): State<AppState>,
    ctx: AuditContext,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::restart_project(&state.pool, &state.config, &state.config_apply_lock, project_id, req.triggered_by).await {
        Ok(event) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_restart",
                "project",
                &project_id.to_string(),
                None::<&serde_json::Value>,
                Some(&event),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": event })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_restart",
                "project",
                &project_id.to_string(),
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

async fn build_project(
    State(state): State<AppState>,
    ctx: AuditContext,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::build_project(&state.pool, project_id, req.triggered_by).await {
        Ok(event) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_build",
                "project",
                &project_id.to_string(),
                None::<&serde_json::Value>,
                Some(&event),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": event })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_build",
                "project",
                &project_id.to_string(),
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

async fn health_check_project(
    State(state): State<AppState>,
    ctx: AuditContext,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::health_check_project(&state.pool, &state.config, &state.config_apply_lock, project_id, req.triggered_by).await {
        Ok(event) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_health_check",
                "project",
                &project_id.to_string(),
                None::<&serde_json::Value>,
                Some(&event),
                &ctx,
                event.status.is_success(),
                None,
            )
            .await;
            Json(json!({ "success": true, "data": event })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "lifecycle_health_check",
                "project",
                &project_id.to_string(),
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
pub struct EventListQuery {
    #[serde(default = "default_limit")]
    limit: i64,
}

fn default_limit() -> i64 {
    50
}

async fn list_events(
    State(state): State<AppState>,
    Path(project_id): Path<i32>,
    Query(query): Query<EventListQuery>,
) -> impl IntoResponse {
    match service::list_events(&state.pool, project_id, query.limit).await {
        Ok(events) => Json(json!({ "success": true, "data": events })).into_response(),
        Err(e) => e.into_response(),
    }
}
