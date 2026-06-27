use axum::{
    extract::{Path, Query, State},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

use crate::state::AppState;

use super::service;

/// 生命周期模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{project_id}/start", post(start_project))
        .route("/{project_id}/stop", post(stop_project))
        .route("/{project_id}/restart", post(restart_project))
        .route("/{project_id}/events", get(list_events))
}

#[derive(Debug, Deserialize)]
pub struct ActionRequest {
    triggered_by: Option<String>,
}

async fn start_project(
    State(state): State<AppState>,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::start_project(&state.pool, project_id, req.triggered_by).await {
        Ok(event) => Json(json!({ "success": true, "data": event })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn stop_project(
    State(state): State<AppState>,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::stop_project(&state.pool, project_id, req.triggered_by).await {
        Ok(event) => Json(json!({ "success": true, "data": event })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn restart_project(
    State(state): State<AppState>,
    Path(project_id): Path<i32>,
    Json(req): Json<ActionRequest>,
) -> impl IntoResponse {
    match service::restart_project(&state.pool, project_id, req.triggered_by).await {
        Ok(event) => Json(json!({ "success": true, "data": event })).into_response(),
        Err(e) => e.into_response(),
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
