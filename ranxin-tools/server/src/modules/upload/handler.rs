use axum::{extract::State, Json};
use crate::{AppState, error::AppError, cos::generate_presigned_url};
use super::{model::*, service};
use serde_json::{json, Value};

/// 生成图片上传预签名 URL（带去重）
///
/// 流程：
/// 1. 查 `uploaded_images` 注册表，若 content_hash 已存在则返回 `exists: true`
///    及已有 cos_url，前端跳过上传直接复用。
/// 2. 不存在则生成 PUT 预签名 URL，object_key 为 `{app}/{tool}/{hash}.webp`。
///    前端 PUT 成功后需调用 `/api/uploads/confirm` 写入注册表。
pub async fn generate_upload_url(
    State(state): State<AppState>,
    Json(req): Json<GenUploadUrlReq>,
) -> Result<Json<Value>, AppError> {
    // 去重：命中则直接复用
    if let Some(existing) = service::find_by_hash(&state.db_pool, &req.content_hash).await {
        return Ok(Json(json!({
            "exists": true,
            "cos_key": existing.cos_key,
            "cos_url": existing.cos_url,
        })));
    }

    // 未命中：用 hash 做 COS 文件名，路径格式 {app}/{tool}/{hash}.webp
    let object_key = format!("{}/{}/{}.webp", req.app, req.tool, req.content_hash);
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

/// 确认上传成功，写入全局注册表
///
/// 前端 PUT 到预签名 URL 成功后调用，使后续相同内容的上传能命中去重。
pub async fn confirm_upload(
    State(state): State<AppState>,
    Json(req): Json<ConfirmUploadReq>,
) -> Result<Json<UploadedImage>, AppError> {
    let img = service::upsert(&state.db_pool, req).await?;
    Ok(Json(img))
}
