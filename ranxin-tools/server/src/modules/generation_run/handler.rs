use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_runs(Path(item_id): Path<Uuid>, State(state): State<AppState>) -> Result<Json<Vec<GenerationRunDetail>>, AppError> {
    let runs = service::list_runs(&state.db_pool, item_id).await?;
    Ok(Json(runs))
}

pub async fn create_run(Path(item_id): Path<Uuid>, State(state): State<AppState>, Json(req): Json<CreateGenerationRunReq>) -> Result<Json<GenerationRunDetail>, AppError> {
    let run = service::create_run(&state.db_pool, item_id, req).await?;
    Ok(Json(run))
}

pub async fn update_run(Path((item_id, run_id)): Path<(Uuid, Uuid)>, State(state): State<AppState>, Json(req): Json<UpdateRunRatingReq>) -> Result<Json<GenerationRunDetail>, AppError> {
    let run = service::update_run(&state.db_pool, item_id, run_id, req).await?;
    Ok(Json(run))
}

pub async fn delete_run(Path((item_id, run_id)): Path<(Uuid, Uuid)>, State(state): State<AppState>) -> Result<Json<Value>, AppError> {
    service::delete_run(&state.db_pool, item_id, run_id).await?;
    Ok(Json(json!({"success": true})))
}
