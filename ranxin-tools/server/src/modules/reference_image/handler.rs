use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list(State(state): State<AppState>) -> Result<Json<Vec<ReferenceImage>>, AppError> {
    let mut items = service::list(&state.db_pool).await?;
    state.apply_cos_urls(&mut items);
    Ok(Json(items))
}

pub async fn create(
    State(state): State<AppState>,
    Json(mut req): Json<CreateReferenceImageReq>,
) -> Result<Json<ReferenceImage>, AppError> {
    req.cos_url = state.cos_object_url(&req.cos_key);
    let item = service::create(&state.db_pool, req).await?;
    Ok(Json(item))
}

pub async fn update(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(req): Json<UpdateReferenceImageReq>,
) -> Result<Json<ReferenceImage>, AppError> {
    let mut item = service::update(&state.db_pool, id, req).await?;
    state.apply_cos_url(&mut item);
    Ok(Json(item))
}

pub async fn delete(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    service::delete(&state.db_pool, id).await?;
    Ok(Json(json!({"success": true})))
}
