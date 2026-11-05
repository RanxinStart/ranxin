use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use sha2::{Digest, Sha256};

use crate::error::AppError;
use crate::AppState;

use super::{format, service};

pub fn routes() -> Router<AppState> {
    Router::new().route("/{file}", get(get_output))
}

fn split_file(file: &str) -> Option<(&str, String)> {
    let (token, extension) = file.rsplit_once('.')?;
    if token.len() != 43
        || !token
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return None;
    }
    let extension = extension.to_ascii_lowercase();
    if !format::EXTENSIONS.iter().any(|candidate| *candidate == extension) {
        return None;
    }
    Some((token, extension))
}

fn etag_for(body: &str) -> String {
    let digest = Sha256::digest(body.as_bytes());
    format!("\"{}\"", hex(&digest))
}

fn hex(bytes: &[u8]) -> String {
    let mut output = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        output.push_str(&format!("{byte:02x}"));
    }
    output
}

fn matches_etag(headers: &HeaderMap, etag: &str) -> bool {
    headers
        .get(header::IF_NONE_MATCH)
        .and_then(|value| value.to_str().ok())
        .map(|value| {
            value.split(',').any(|candidate| {
                let candidate = candidate.trim();
                let candidate = candidate.strip_prefix("W/").unwrap_or(candidate);
                candidate == etag || candidate == "*"
            })
        })
        .unwrap_or(false)
}

async fn get_output(
    State(state): State<AppState>,
    Path(file): Path<String>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let Some((token, extension)) = split_file(&file) else {
        return Err(AppError::NotFound("输出不存在".to_string()));
    };
    let output = service::resolve_public(&state.db_pool, token, &extension).await?;
    let etag = etag_for(&output.body);

    if matches_etag(&headers, &etag) {
        let mut response = StatusCode::NOT_MODIFIED.into_response();
        let response_headers = response.headers_mut();
        response_headers.insert(
            header::ETAG,
            HeaderValue::from_str(&etag)
                .map_err(|_| AppError::Internal("ETag 生成失败".to_string()))?,
        );
        response_headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, no-cache, must-revalidate"),
        );
        return Ok(response);
    }

    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, output.content_type)
        .header(header::CONTENT_DISPOSITION, "inline")
        .header(header::CACHE_CONTROL, "private, no-cache, must-revalidate")
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::ETAG, etag)
        .body(Body::from(output.body))
        .map_err(|err| AppError::Internal(format!("构建响应失败: {err}")))
}
