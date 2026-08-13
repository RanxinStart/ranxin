use axum::{
    extract::{Extension, Path, State},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use serde_json::json;

use crate::{error::AppError, modules::auth::model::AuthUser, state::AppState};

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
    let result = service::create_api_key(&state.pool, &client_name, Some(current.user_id as i64))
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

/// 校验明文 API Key 处理器（公开端点，不校验 super_admin，供 MCP 调用）
pub async fn verify(
    State(state): State<AppState>,
    Json(body): Json<VerifyApiKeyRequest>,
) -> Result<impl IntoResponse, AppError> {
    let result = service::verify_api_key(&state.pool, &body.api_key).await?;
    Ok(Json(json!({ "success": true, "data": result })))
}

/// 校验明文 API Key 的请求体
#[derive(Debug, Deserialize)]
pub struct VerifyApiKeyRequest {
    pub api_key: String,
}