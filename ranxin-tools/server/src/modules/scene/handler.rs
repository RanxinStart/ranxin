use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError, cos::generate_presigned_url};
use super::{model::*, service};
use serde_json::{json, Value};

pub async fn list_scenes(State(state): State<AppState>) -> Result<Json<Vec<Scene>>, AppError> {
    let scenes = service::list_scenes(&state.db_pool).await?;
    Ok(Json(scenes))
}

pub async fn create_scene(State(state): State<AppState>, Json(req): Json<CreateSceneReq>) -> Result<Json<Scene>, AppError> {
    let scene = service::create_scene(&state.db_pool, req).await?;
    Ok(Json(scene))
}

pub async fn get_scene(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Value>, AppError> {
    let scene = service::get_scene(&state.db_pool, id).await?;
    let images = service::list_images(&state.db_pool, id).await?;
    let mut scene_images: Vec<_> = images.into_iter().filter(|i| i.result_id.is_none()).collect();
    state.apply_cos_urls(&mut scene_images);
    
    Ok(Json(json!({
        "scene": scene,
        "images": scene_images
    })))
}

pub async fn update_scene(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<UpdateSceneReq>) -> Result<Json<Scene>, AppError> {
    let scene = service::update_scene(&state.db_pool, id, req).await?;
    Ok(Json(scene))
}

pub async fn delete_scene(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Value>, AppError> {
    service::delete_scene(&state.db_pool, id).await?;
    Ok(Json(json!({"success": true})))
}

pub async fn clone_scene(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Scene>, AppError> {
    let scene = service::clone_scene(&state.db_pool, id).await?;
    Ok(Json(scene))
}

pub async fn generate_upload_url(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<GenUploadUrlReq>) -> Result<Json<Value>, AppError> {
    let object_key = format!("scenes/{}/{}", id, req.filename);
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

pub async fn register_image(State(state): State<AppState>, Path(id): Path<Uuid>, Json(mut req): Json<RegisterImageReq>) -> Result<Json<SceneImage>, AppError> {
    req.cos_url = state.cos_object_url(&req.cos_key);
    let img = service::register_image(&state.db_pool, id, None, req).await?;
    Ok(Json(img))
}

pub async fn delete_image(State(state): State<AppState>, Path((_, img_id)): Path<(Uuid, Uuid)>) -> Result<Json<Value>, AppError> {
    service::delete_image(&state.db_pool, img_id).await?;
    Ok(Json(json!({"success": true})))
}

pub async fn list_results(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<Vec<SceneResult>>, AppError> {
    let results = service::list_results(&state.db_pool, id).await?;
    Ok(Json(results))
}

pub async fn create_result(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<CreateResultReq>) -> Result<Json<SceneResult>, AppError> {
    let result = service::create_result(&state.db_pool, id, req).await?;
    Ok(Json(result))
}

pub async fn get_result(State(state): State<AppState>, Path((scene_id, result_id)): Path<(Uuid, Uuid)>) -> Result<Json<Value>, AppError> {
    let result = service::get_result(&state.db_pool, result_id).await?;
    let images = service::list_images(&state.db_pool, scene_id).await?;
    let mut result_images: Vec<_> = images.into_iter().filter(|i| i.result_id == Some(result_id)).collect();
    state.apply_cos_urls(&mut result_images);
    
    Ok(Json(json!({
        "result": result,
        "images": result_images
    })))
}

pub async fn delete_result(State(state): State<AppState>, Path((_, result_id)): Path<(Uuid, Uuid)>) -> Result<Json<Value>, AppError> {
    service::delete_result(&state.db_pool, result_id).await?;
    Ok(Json(json!({"success": true})))
}

pub async fn generate_result_upload_url(State(state): State<AppState>, Path((scene_id, result_id)): Path<(Uuid, Uuid)>, Json(req): Json<GenUploadUrlReq>) -> Result<Json<Value>, AppError> {
    let object_key = format!("scenes/{}/results/{}/{}", scene_id, result_id, req.filename);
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

pub async fn register_result_image(State(state): State<AppState>, Path((scene_id, result_id)): Path<(Uuid, Uuid)>, Json(mut req): Json<RegisterImageReq>) -> Result<Json<SceneImage>, AppError> {
    req.cos_url = state.cos_object_url(&req.cos_key);
    let img = service::register_image(&state.db_pool, scene_id, Some(result_id), req).await?;
    Ok(Json(img))
}
