use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::json;

pub async fn list_pre_prompts(State(state): State<AppState>) -> Result<Json<Vec<PrePrompt>>, AppError> {
    let items = service::list_pre_prompts(&state.db_pool).await?;
    Ok(Json(items))
}

pub async fn create_pre_prompt(State(state): State<AppState>, Json(req): Json<CreatePrePromptReq>) -> Result<Json<PrePrompt>, AppError> {
    let item = service::create_pre_prompt(&state.db_pool, req).await?;
    Ok(Json(item))
}

pub async fn update_pre_prompt(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<UpdatePrePromptReq>) -> Result<Json<PrePrompt>, AppError> {
    let item = service::update_pre_prompt(&state.db_pool, id, req).await?;
    Ok(Json(item))
}

pub async fn delete_pre_prompt(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<serde_json::Value>, AppError> {
    service::delete_pre_prompt(&state.db_pool, id).await?;
    Ok(Json(json!({"success": true})))
}
