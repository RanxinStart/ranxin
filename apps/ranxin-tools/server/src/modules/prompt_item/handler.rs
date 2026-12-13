use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_prompt_items(State(state): State<AppState>) -> Result<Json<Vec<PromptItemListItem>>, AppError> {
    let items = service::list_top_level_items(&state.db_pool).await?;
    Ok(Json(items))
}

pub async fn list_results(State(state): State<AppState>) -> Result<Json<Vec<PromptResultListItem>>, AppError> {
    let mut items = service::list_results(&state.db_pool).await?;
    for item in &mut items {
        state.apply_cos_urls(&mut item.images);
    }
    Ok(Json(items))
}

pub async fn create_prompt_item(State(state): State<AppState>, Json(req): Json<CreatePromptItemReq>) -> Result<Json<PromptItem>, AppError> {
    let item = service::create_prompt_item(&state.db_pool, req).await?;
    Ok(Json(item))
}

pub async fn get_prompt_item(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<PromptItemDetail>, AppError> {
    let mut detail = service::get_prompt_item_detail(&state.db_pool, id).await?;
    state.apply_cos_urls(&mut detail.images);
    for child in &mut detail.children {
        state.apply_cos_urls(&mut child.images);
    }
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

pub async fn fork_prompt_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    payload: Option<Json<ForkReq>>,
) -> Result<Json<Value>, AppError> {
    let req = payload.map(|p| p.0).unwrap_or_default();
    let item = service::fork_prompt_item(&state.db_pool, id, req).await?;
    Ok(Json(json!({"id": item.id})))
}

pub async fn create_result(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(mut req): Json<CreateResultReq>,
) -> Result<Json<PromptItem>, AppError> {
    if let Some(images) = req.images.as_mut() {
        for img in images {
            img.cos_url = state.cos_object_url(&img.cos_key);
        }
    }
    let item = service::create_result(&state.db_pool, id, req).await?;
    Ok(Json(item))
}

pub async fn update_result(
    State(state): State<AppState>,
    Path((id, rid)): Path<(Uuid, Uuid)>,
    Json(req): Json<UpdatePromptItemReq>,
) -> Result<Json<PromptItem>, AppError> {
    // 校验 rid 是 id 的子结果
    let parent = service::get_prompt_item(&state.db_pool, rid).await?;
    if parent.parent_id != Some(id) {
        return Err(AppError::NotFound("Result not found under this prompt item".to_string()));
    }
    let item = service::update_prompt_item(&state.db_pool, rid, req).await?;
    Ok(Json(item))
}

pub async fn delete_result(
    State(state): State<AppState>,
    Path((id, rid)): Path<(Uuid, Uuid)>,
) -> Result<Json<Value>, AppError> {
    // 校验 rid 是 id 的子结果
    let parent = service::get_prompt_item(&state.db_pool, rid).await?;
    if parent.parent_id != Some(id) {
        return Err(AppError::NotFound("Result not found under this prompt item".to_string()));
    }
    service::delete_prompt_item(&state.db_pool, rid).await?;
    Ok(Json(json!({"success": true})))
}

pub async fn add_images(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(mut images): Json<Vec<CreateImageReq>>,
) -> Result<Json<Vec<PromptItemImage>>, AppError> {
    for img in &mut images {
        img.cos_url = state.cos_object_url(&img.cos_key);
    }
    let inserted = service::add_images(&state.db_pool, id, images).await?;
    Ok(Json(inserted))
}

pub async fn delete_image(
    State(state): State<AppState>,
    Path((id, image_id)): Path<(Uuid, Uuid)>,
) -> Result<Json<Value>, AppError> {
    service::delete_image(&state.db_pool, id, image_id).await?;
    Ok(Json(json!({"success": true})))
}

pub async fn reorder_images(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(req): Json<ReorderImagesReq>,
) -> Result<Json<Value>, AppError> {
    service::reorder_images(&state.db_pool, id, req.image_ids).await?;
    Ok(Json(json!({"success": true})))
}
