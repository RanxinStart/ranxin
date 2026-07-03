use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_versions(Path(item_id): Path<Uuid>, State(state): State<AppState>) -> Result<Json<Vec<PromptVersion>>, AppError> {
    let versions = service::list_versions(&state.db_pool, item_id).await?;
    Ok(Json(versions))
}

pub async fn create_version(Path(item_id): Path<Uuid>, State(state): State<AppState>, Json(req): Json<CreatePromptVersionReq>) -> Result<Json<PromptVersion>, AppError> {
    let version = service::create_version(&state.db_pool, item_id, req).await?;
    Ok(Json(version))
}

pub async fn update_version(Path((item_id, version_id)): Path<(Uuid, Uuid)>, State(state): State<AppState>, Json(req): Json<UpdateVersionRatingReq>) -> Result<Json<PromptVersion>, AppError> {
    let version = service::update_version(&state.db_pool, item_id, version_id, req).await?;
    Ok(Json(version))
}

pub async fn delete_version(Path((item_id, version_id)): Path<(Uuid, Uuid)>, State(state): State<AppState>) -> Result<Json<Value>, AppError> {
    service::delete_version(&state.db_pool, item_id, version_id).await?;
    Ok(Json(json!({"success": true})))
}
