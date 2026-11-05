use axum::{
    extract::{Path, State},
    http::{
        header::{CACHE_CONTROL, CONTENT_TYPE, ETAG, IF_NONE_MATCH},
        HeaderMap, HeaderValue, StatusCode,
    },
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use sha2::{Digest, Sha256};

use crate::error::AppError;
use crate::AppState;

use super::service;

/// 公开输出路由（挂载于 `/cfg`，不经过统一登录，仅校验 token）
pub fn public_routes() -> Router<AppState> {
    Router::new()
        .route("/p/{file}", get(profile_output))
        .route("/r/{file}", get(ruleset_output))
}

async fn profile_output(
    State(state): State<AppState>,
    Path(file): Path<String>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let token = yaml_token(&file)?;
    let row = service::find_public_token(&state.db_pool, token, "profile").await?;
    let body = service::latest_published_rendered(&state.db_pool, row.scope_id).await?;
    service::touch_token(&state.db_pool, row.id).await?;
    Ok(yaml_response(body, &headers))
}

async fn ruleset_output(
    State(state): State<AppState>,
    Path(file): Path<String>,
    headers: HeaderMap,
) -> Result<Response, AppError> {
    let token = yaml_token(&file)?;
    let row = service::find_public_token(&state.db_pool, token, "snippet").await?;
    let body = service::snippet_content(&state.db_pool, row.scope_id).await?;
    service::touch_token(&state.db_pool, row.id).await?;
    Ok(yaml_response(body, &headers))
}

fn yaml_token(file: &str) -> Result<&str, AppError> {
    file.strip_suffix(".yaml")
        .filter(|t| !t.is_empty())
        .ok_or_else(|| AppError::NotFound("Not Found".into()))
}

fn yaml_response(body: String, request_headers: &HeaderMap) -> Response {
    let etag = format!("\"{}\"", hex::encode(Sha256::digest(body.as_bytes())));
    let if_none_match = request_headers
        .get(IF_NONE_MATCH)
        .and_then(|v| v.to_str().ok())
        .map(str::trim);

    if if_none_match == Some(etag.as_str()) {
        let mut response = StatusCode::NOT_MODIFIED.into_response();
        apply_headers(&mut response, &etag);
        return response;
    }

    let mut response = body.into_response();
    apply_headers(&mut response, &etag);
    response
}

fn apply_headers(response: &mut Response, etag: &str) {
    let headers = response.headers_mut();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("text/yaml; charset=utf-8"),
    );
    headers.insert(
        CACHE_CONTROL,
        HeaderValue::from_static("private, max-age=60"),
    );
    if let Ok(value) = HeaderValue::from_str(etag) {
        headers.insert(ETAG, value);
    }
}
