use axum::{extract::State, http::HeaderMap, Json};
use crate::{cos::{self, generate_presigned_url}, error::AppError, AppState};
use super::{limiter::client_ip, model::*, service};
use serde_json::{json, Value};

/// 单张图片大小上限：10MB
///
/// 在签发预签名 URL 阶段（按前端申报）与确认阶段（按 COS 对象实际大小 HEAD）
/// 双层拦截，防止超限图片进入 COS 造成存储费用膨胀。
const MAX_IMAGE_BYTES: i64 = 10 * 1024 * 1024;

/// 上传接口限流阈值：60 秒窗口内每个 IP 最多 30 次请求。
/// 正常用户一次上传约 2 次请求（image + confirm），阈值留足余量，
/// 同时限制小人批量刷签名/确认的速率。
pub const UPLOAD_MAX_PER_WINDOW: usize = 30;
pub const UPLOAD_WINDOW_SECS: i64 = 60;

/// 生成图片上传预签名 URL（带去重 + 限流 + 大小申报校验）
///
/// 流程：
/// 1. 限流：按客户端 IP 统计窗口内请求次数，超限返回 429。
/// 2. 查 `uploaded_images` 注册表，若 content_hash 已存在则返回 `exists: true`
///    及已有 cos_url，前端跳过上传直接复用。
/// 3. 校验前端申报的 size_bytes 是否超过 10MB 上限，超限直接 413 拦截，
///    避免浪费签名申请与上传流量。
/// 4. 通过则生成 PUT 预签名 URL，object_key 为 `{app}/{tool}/{hash}.webp`。
///    前端 PUT 成功后需调用 `/api/uploads/confirm` 写入注册表。
pub async fn generate_upload_url(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<GenUploadUrlReq>,
) -> Result<Json<Value>, AppError> {
    // 限流：IP + 上传端点共用同一窗口
    let ip = client_ip(&headers);
    if !is_upload_allowed(&state, &ip).await {
        return Err(AppError::RateLimited("上传过于频繁，请 1 分钟后再试".into()));
    }

    // 去重：命中则直接复用（URL 由 cos_key + 当前配置推导，不信任库内历史域名）
    if let Some(existing) = service::find_by_hash(&state.db_pool, &req.content_hash).await {
        return Ok(Json(json!({
            "exists": true,
            "cos_key": existing.cos_key,
            "cos_url": state.cos_object_url(&existing.cos_key),
        })));
    }

    // 大小申报校验：超限在签发前拦截（大小非负校验兜底）
    if let Some(size) = req.size_bytes {
        if size <= 0 {
            return Err(AppError::BadRequest("size_bytes 必须为正数".into()));
        }
        if size > MAX_IMAGE_BYTES {
            return Err(AppError::PayloadTooLarge(format!(
                "图片超过大小限制（最大 {}MB）",
                MAX_IMAGE_BYTES / (1024 * 1024)
            )));
        }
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

/// 确认上传成功，写入全局注册表（带去重）
///
/// 限流检查后，主动向 COS 发起 HEAD 请求作权威校验：
/// - 对象不存在 → 400（确认的是未真正上传成功的内容）
/// - 对象实际大小超过 10MB → 413（客户端申报也可能被绕过）
/// 校验通过后才写入注册表，使后续相同内容的上传能命中去重。
pub async fn confirm_upload(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(mut req): Json<ConfirmUploadReq>,
) -> Result<Json<UploadedImage>, AppError> {
    // 限流：IP + 上传端点共用同一窗口
    let ip = client_ip(&headers);
    if !is_upload_allowed(&state, &ip).await {
        return Err(AppError::RateLimited("上传过于频繁，请 1 分钟后再试".into()));
    }

    // COS 对象权威校验：存在性 + 实际大小
    let actual_size = cos::head_cos_object(&state, &req.cos_key).await?;
    if actual_size > MAX_IMAGE_BYTES {
        return Err(AppError::PayloadTooLarge(format!(
            "图片超过大小限制（最大 {}MB）",
            MAX_IMAGE_BYTES / (1024 * 1024)
        )));
    }

    // cos_url 由服务端按配置推导（SSOT），忽略客户端传入值
    req.cos_url = state.cos_object_url(&req.cos_key);

    let img = service::upsert(&state.db_pool, req).await?;
    Ok(Json(img))
}

/// 限流辅助：检查当前 IP 是否放行
async fn is_upload_allowed(state: &AppState, ip: &str) -> bool {
    state.upload_limiter.is_allowed(&format!("upload:{}", ip)).await
}