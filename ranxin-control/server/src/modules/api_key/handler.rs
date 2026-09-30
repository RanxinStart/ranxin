use axum::{
    extract::{Extension, Path, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::{
    error::AppError,
    extractors::AuditContext,
    modules::auth::model::AuthUser,
    state::AppState,
};

use super::model::CreateApiKeyRequest;
use super::service;

/// 创建 API Key 处理器（仅 super_admin）
pub async fn create(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Json(req): Json<CreateApiKeyRequest>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可创建 API Key".into()));
    }
    let client_name = req.client_name.trim().to_string();
    if client_name.is_empty() {
        return Err(AppError::BadRequest("client_name 不能为空".into()));
    }
    let result = service::create_api_key(
        &state.pool,
        &client_name,
        Some(current.user_id as i64),
        state.config.aes_key.as_ref(),
    )
    .await?;
    Ok(Json(json!({ "success": true, "data": result })))
}

/// 查询 API Key 列表处理器（仅 super_admin）
pub async fn list(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可查看 API Key".into()));
    }
    let items = service::list_api_keys(&state.pool).await?;
    Ok(Json(json!({ "success": true, "data": items })))
}

/// 吊销 API Key 处理器（仅 super_admin）
pub async fn revoke(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i64>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可吊销 API Key".into()));
    }
    service::revoke_api_key(&state.pool, id).await?;
    Ok(Json(json!({ "success": true })))
}

/// 从请求头提取客户端来源 IP（尽力而为）
///
/// 优先级：X-Forwarded-For 首个地址（调用链各层代理追加）> X-Real-IP > None。
/// 提取不到时由 service 层保留该 Key 上次记录的 IP。
///
/// XFF 可被客户端伪造：截断至 64 字符（IPv6 最长 45）防止超长值落库。
fn extract_client_ip(headers: &HeaderMap) -> Option<String> {
    const MAX_IP_LEN: usize = 64;
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next() {
            let ip = first.trim();
            if !ip.is_empty() {
                return Some(ip.chars().take(MAX_IP_LEN).collect());
            }
        }
    }
    headers
        .get("x-real-ip")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().chars().take(MAX_IP_LEN).collect::<String>())
        .filter(|s| !s.is_empty())
}

/// 回显 API Key 明文处理器（仅 super_admin）
///
/// 返回 `{"success":true,"data":{"api_key":"..."}}`。
/// 存量 Key（无加密存档）或 CONTROL_AES_KEY 未配置时返回错误提示。
pub async fn reveal(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i64>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可查看 API Key 明文".into()));
    }
    let api_key = service::reveal_api_key(&state.pool, id, state.config.aes_key.as_ref()).await?;
    Ok(Json(json!({ "success": true, "data": { "api_key": api_key } })))
}

/// 校验明文 API Key 处理器（公开端点，不校验 super_admin，供 MCP 调用）
///
/// 命中时记录 last_used_at / last_used_ip（IP 取自 X-Forwarded-For/X-Real-IP，
/// 由各子系统 middleware 透传原始客户端 IP）。
pub async fn verify(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<VerifyApiKeyRequest>,
) -> Result<impl IntoResponse, AppError> {
    let client_ip = extract_client_ip(&headers);
    let result = service::verify_api_key(
        &state.pool,
        &body.api_key,
        client_ip.as_deref(),
        state.config.aes_key.as_ref(),
    )
    .await?;
    Ok(Json(json!({ "success": true, "data": result })))
}

/// 校验明文 API Key 的请求体
#[derive(Debug, Deserialize)]
pub struct VerifyApiKeyRequest {
    pub api_key: String,
}

/// 查询内部 Root Key 处理器（仅 super_admin；不存在时 data 为 null）
pub async fn get_root(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可查看内部 Root Key".into()));
    }
    let info = service::get_root_key(&state.pool).await?;
    Ok(Json(json!({ "success": true, "data": info })))
}

/// 轮换内部 Root Key 处理器（仅 super_admin）
///
/// 审计仅记录前后缀等元信息，明文只出现在本接口响应体中，绝不写入审计日志。
pub async fn rotate_root(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可轮换内部 Root Key".into()));
    }
    let before = service::get_root_key(&state.pool).await?;
    let result =
        service::rotate_root_key(&state.pool, Some(current.user_id as i64), state.config.aes_key.as_ref())
            .await?;
    let after = service::get_root_key(&state.pool).await?;
    let _ = crate::modules::audit::service::log_operation(
        &state.pool,
        "rotate_root_api_key",
        "api_key",
        &result.id.to_string(),
        before.as_ref(),
        after.as_ref(),
        &ctx,
        true,
        None,
    )
    .await;
    Ok(Json(json!({ "success": true, "data": result })))
}