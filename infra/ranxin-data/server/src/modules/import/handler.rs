use axum::extract::{Extension, Path, State};
use axum::http::HeaderMap;
use axum::Json;

use crate::error::AppResult;
use crate::modules::auth::model::AuthUser;
use crate::modules::auth::service::client_ip;
use crate::AppState;

use super::model::*;
use super::service::ImportService;

/// 分片上传
pub async fn upload_chunk(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Json(req): Json<ChunkUploadRequest>,
) -> AppResult<Json<ChunkUploadResponse>> {
    let resp = ImportService::upload_chunk(
        &state,
        req,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(resp))
}

/// 创建导入任务
pub async fn create_import(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Json(req): Json<CreateImportRequest>,
) -> AppResult<Json<ImportJobResponse>> {
    let resp = ImportService::create_import(
        &state,
        req,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(resp))
}

/// 查询导入任务状态
pub async fn get_import(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    Path(id): Path<i64>,
) -> AppResult<Json<ImportJobResponse>> {
    let job = ImportService::get(&state, id, &user.username).await?;
    Ok(Json(job))
}
