use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError, cos::generate_presigned_url};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_prompt_items(State(state): State<AppState>) -> Result<Json<Vec<PromptItem>>, AppError> {
    let items = service::list_prompt_items(&state.db_pool).await?;
    Ok(Json(items))
}

pub async fn create_prompt_item(State(state): State<AppState>, Json(req): Json<CreatePromptItemReq>) -> Result<Json<PromptItem>, AppError> {
    let item = service::create_prompt_item(&state.db_pool, req).await?;
    Ok(Json(item))
}

pub async fn get_prompt_item(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<PromptItemDetail>, AppError> {
    let detail = service::get_prompt_item_detail(&state.db_pool, id).await?;
    Ok(Json(detail))
}

pub async fn update_prompt_item(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<UpdatePromptItemReq>) -> Result<Json<PromptItem>, AppError> {
    let item = service::update_prompt_item(&state.db_pool, id, req).await?;
    Ok(Json(item))
}

pub async fn delete_prompt_item(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Value>, AppError> {
    service::delete_prompt_item(&state.db_pool, id).await?;
    Ok(Json(json!({"success": true})))
}

pub async fn fork_prompt_item(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Value>, AppError> {
    let item = service::fork_prompt_item(&state.db_pool, id).await?;
    Ok(Json(json!({"id": item.id})))
}

pub async fn generate_upload_url(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<GenUploadUrlReq>) -> Result<Json<Value>, AppError> {
    let object_key = format!("prompt-items/{}/{}", id, req.filename);
    let (upload_url, cos_url) = generate_presigned_url(
        &state.config.cos_secret_id,
        &state.config.cos_secret_key,
        &state.config.cos_bucket,
        &state.config.cos_region,
        &object_key,
        "put",
        3600,
        &req.content_type,
        state.config.cos_custom_domain.as_deref(),
    );
    Ok(Json(json!({
        "upload_url": upload_url,
        "cos_key": object_key,
        "cos_url": cos_url
    })))
}
