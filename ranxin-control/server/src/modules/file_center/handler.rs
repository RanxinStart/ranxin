use axum::{
    body::{to_bytes, Body},
    extract::{Path, Request, State},
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    Extension, Json,
};
use serde_json::json;
use uuid::Uuid;

use super::service;
use crate::{
    error::{AppError, AppResult},
    modules::auth::model::AuthUser,
    state::AppState,
};

pub async fn list(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
) -> AppResult<impl IntoResponse> {
    if user.role != "super_admin" {
        return Err(AppError::Forbidden("需要超级管理员权限".into()));
    }
    Ok(Json(
        json!({"success": true, "data": service::list(&state.pool).await?}),
    ))
}

fn authorize(state: &AppState, project: &str, headers: &HeaderMap) -> AppResult<()> {
    let token = headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    service::authorize(&state.config.file_project_keys, project, token)
}

pub async fn upload(
    State(state): State<AppState>,
    Path(project): Path<String>,
    request: Request,
) -> AppResult<impl IntoResponse> {
    authorize(&state, &project, request.headers())?;
    let _permit = state
        .file_io
        .clone()
        .try_acquire_owned()
        .map_err(|_| AppError::TooManyRequests("文件操作繁忙".into()))?;
    let bytes = match to_bytes(request.into_body(), service::MAX_BYTES).await {
        Ok(bytes) => bytes,
        Err(_) => return Ok(StatusCode::PAYLOAD_TOO_LARGE.into_response()),
    };
    let file = service::upload(&state.pool, &state.config.file_store_dir, &project, &bytes).await?;
    Ok(Json(file).into_response())
}

pub async fn download(
    State(state): State<AppState>,
    Path((project, id)): Path<(String, Uuid)>,
    headers: HeaderMap,
) -> AppResult<impl IntoResponse> {
    authorize(&state, &project, &headers)?;
    let permit = state
        .file_io
        .clone()
        .try_acquire_owned()
        .map_err(|_| AppError::TooManyRequests("文件操作繁忙".into()))?;
    let bytes = service::download(&state.pool, &state.config.file_store_dir, &project, id).await?;
    let bytes = axum::body::Bytes::from_owner(FilePayload {
        bytes,
        _permit: permit,
    });
    Ok((
        [
            (header::CONTENT_TYPE, "application/octet-stream"),
            (header::CACHE_CONTROL, "no-store"),
        ],
        Body::from(bytes),
    ))
}

struct FilePayload {
    bytes: Vec<u8>,
    _permit: tokio::sync::OwnedSemaphorePermit,
}

impl AsRef<[u8]> for FilePayload {
    fn as_ref(&self) -> &[u8] {
        &self.bytes
    }
}
