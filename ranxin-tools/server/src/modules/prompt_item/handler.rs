use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError, cos::generate_presigned_url};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_prompt_items(State(state): State<AppState>) -> Result<Json<Vec<PromptItemListItem>>, AppError> {
    let items = service::list_top_level_items(&state.db_pool).await?;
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

pub async fn fork_prompt_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    payload: Option<Json<ForkReq>>,
) -> Result<Json<Value>, AppError> {
    let req = payload.map(|p| p.0).unwrap_or_default();
    let item = service::fork_prompt_item(&state.db_pool, id, req).await?;
    Ok(Json(json!({"id": item.id})))
}

pub async fn generate_upload_url(State(state): State<AppState>, Path(_id): Path<Uuid>, Json(req): Json<GenUploadUrlReq>) -> Result<Json<Value>, AppError> {
    // 先查重：如果 DB 里已有相同 content_hash 的记录，直接复用 cos_url，跳过上传
    if let Some(existing) = service::find_image_by_hash(&state.db_pool, &req.content_hash).await {
        return Ok(Json(json!({
            "exists": true,
            "cos_key": existing.cos_key,
            "cos_url": existing.cos_url,
        })));
    }

    // 不存在：用 hash 做 COS 文件名，路径格式 {app}/{tool}/{hash}.webp
    let object_key = format!("ranxin-tools/scene-manager/{}.webp", req.content_hash);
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
        "exists": false,
        "upload_url": upload_url,
        "cos_key": object_key,
        "cos_url": cos_url,
    })))
}

pub async fn create_result(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(req): Json<CreateResultReq>,
) -> Result<Json<PromptItem>, AppError> {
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
    Json(images): Json<Vec<CreateImageReq>>,
) -> Result<Json<Vec<PromptItemImage>>, AppError> {
    let inserted = service::add_images(&state.db_pool, id, images).await?;
    Ok(Json(inserted))
}
