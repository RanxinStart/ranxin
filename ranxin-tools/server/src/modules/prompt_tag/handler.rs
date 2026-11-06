use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_tags(State(state): State<AppState>) -> Result<Json<Vec<PromptTagListItem>>, AppError> {
    let items = service::list_tags(&state.db_pool).await?;
    Ok(Json(items))
}

pub async fn create_tag(State(state): State<AppState>, Json(req): Json<CreatePromptTagReq>) -> Result<Json<PromptTag>, AppError> {
    let tag = service::create_tag(&state.db_pool, req).await?;
    Ok(Json(tag))
}

pub async fn update_tag(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<UpdatePromptTagReq>) -> Result<Json<PromptTag>, AppError> {
    let tag = service::update_tag(&state.db_pool, id, req).await?;
    Ok(Json(tag))
}

pub async fn delete_tag(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Value>, AppError> {
    service::delete_tag(&state.db_pool, id).await?;
    Ok(Json(json!({ "success": true })))
}

pub async fn set_image_tags(
    State(state): State<AppState>,
    Path(image_id): Path<Uuid>,
    Json(req): Json<SetImageTagsReq>,
) -> Result<Json<Vec<PromptTag>>, AppError> {
    let tags = service::set_image_tags(&state.db_pool, image_id, req.tag_ids).await?;
    Ok(Json(tags))
}
