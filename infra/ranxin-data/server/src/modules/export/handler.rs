use axum::extract::{Extension, Path, State};
use axum::http::HeaderMap;
use axum::Json;
use axum::response::IntoResponse;

use crate::error::AppResult;
use crate::modules::auth::model::AuthUser;
use crate::modules::auth::service::client_ip;
use crate::AppState;

use super::model::*;
use super::service::ExportService;

/// 创建导出任务
pub async fn create_export(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Json(req): Json<CreateExportRequest>,
) -> AppResult<Json<i64>> {
    let id = ExportService::create(&state, req, &user.username, &client_ip(&headers)).await?;
    Ok(Json(id))
}

/// 列出导出任务
pub async fn list_exports(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
) -> AppResult<Json<Vec<ExportJobResponse>>> {
    let jobs = ExportService::list(&state, &user.username, &client_ip(&headers)).await?;
    Ok(Json(jobs))
}

/// 获取单个任务状态
pub async fn get_export(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<Json<ExportJobResponse>> {
    let job = ExportService::get(&state, id, &user.username, &client_ip(&headers)).await?;
    Ok(Json(job))
}

/// 下载导出文件
pub async fn download_export(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path(id): Path<i64>,
) -> AppResult<impl IntoResponse> {
    use axum::body::Body;
    use axum::http::{header, StatusCode};
    use axum::response::Response;
    use tokio_util::io::ReaderStream;

    let job = ExportService::get(&state, id, &user.username, &client_ip(&headers)).await?;
    if job.status != "success" {
        return Ok(Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .body(Body::from("export not ready"))
            .unwrap());
    }
    let filepath = job.file_path.ok_or_else(|| {
        crate::error::AppError::Internal("file_path missing".into())
    })?;

    let file = tokio::fs::File::open(&filepath).await.map_err(|e| {
        crate::error::AppError::Io(e)
    })?;
    let stream = ReaderStream::new(file);
    let body = Body::from_stream(stream);

    let filename = std::path::Path::new(&filepath)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("export");

    Ok(Response::builder()
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}\"", filename),
        )
        .body(body)
        .unwrap())
}
