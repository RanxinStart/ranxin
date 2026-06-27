use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{delete, get, post, put},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

use crate::state::AppState;

use super::model::{ProjectRequest, ProjectStatus};
use super::service;

/// 项目模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list_projects))
        .route("/", post(create_project))
        .route("/{id}", get(get_project))
        .route("/{id}", put(update_project))
        .route("/{id}", delete(unregister_project))
        .route("/{id}/status", put(update_status))
}

#[derive(Debug, Deserialize)]
pub struct ListQuery {
    status: Option<ProjectStatus>,
}

async fn list_projects(
    State(state): State<AppState>,
    Query(query): Query<ListQuery>,
) -> impl IntoResponse {
    match service::list_projects(&state.pool, query.status).await {
        Ok(projects) => Json(json!({ "success": true, "data": projects })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn get_project(State(state): State<AppState>, Path(id): Path<i32>) -> impl IntoResponse {
    match service::get_project(&state.pool, id).await {
        Ok(project) => Json(json!({ "success": true, "data": project })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn create_project(
    State(state): State<AppState>,
    Json(req): Json<ProjectRequest>,
) -> impl IntoResponse {
    match service::create_project(&state.pool, req).await {
        Ok(project) => (StatusCode::CREATED, Json(json!({ "success": true, "data": project }))).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn update_project(
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<ProjectRequest>,
) -> impl IntoResponse {
    match service::update_project(&state.pool, id, req).await {
        Ok(project) => Json(json!({ "success": true, "data": project })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn unregister_project(State(state): State<AppState>, Path(id): Path<i32>) -> impl IntoResponse {
    match service::unregister_project(&state.pool, id).await {
        Ok(_) => Json(json!({ "success": true })).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Debug, Deserialize)]
pub struct StatusUpdateRequest {
    status: ProjectStatus,
}

async fn update_status(
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<StatusUpdateRequest>,
) -> impl IntoResponse {
    match service::update_project_status(&state.pool, id, req.status).await {
        Ok(project) => Json(json!({ "success": true, "data": project })).into_response(),
        Err(e) => e.into_response(),
    }
}
