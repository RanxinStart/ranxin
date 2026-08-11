use axum::{
    extract::State,
    http::StatusCode,
    response::IntoResponse,
    routing::post,
    Json, Router,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};
use serde_json::json;

use crate::AppState;

use super::model::{AuthClaims, ControlLoginResponse, LoginRequest, LoginResponse};

/// 鉴权模块路由
pub fn routes() -> Router<AppState> {
    Router::new().route("/login", post(login))
}

/// 登录 handler：代理调用 ranxin-control 统一鉴权中心
///
/// 将凭证转发给 control 的 /api/auth/login，从 Set-Cookie 提取 auth_token（JWT），
/// 用本地共享 JWT_SECRET 校验签名后返回给前端。
async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    // 调用 control 统一鉴权登录 API
    let client = reqwest::Client::new();
    let control_login_url = format!(
        "{}/api/auth/login",
        state.config.control_url.trim_end_matches('/')
    );

    let resp = client
        .post(&control_login_url)
        .json(&json!({
            "username": req.username,
            "password": req.password,
        }))
        .send()
        .await
        .map_err(|e| {
            tracing::error!("Failed to call control login API: {}", e);
            (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权服务不可用" })),
            )
        })?;

    let status = resp.status();
    let resp_headers = resp.headers().clone();
    let body_text = resp.text().await.map_err(|e| {
        tracing::error!("Failed to read control login response: {}", e);
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权服务响应异常" })),
        )
    })?;

    // control 登录失败
    if !status.is_success() {
        let control_resp: ControlLoginResponse = serde_json::from_str(&body_text)
            .unwrap_or_else(|_| ControlLoginResponse {
                success: false,
                data: None,
                error: Some("统一鉴权服务返回非 JSON 响应".to_string()),
            });
        let msg = control_resp.error.unwrap_or_else(|| "登录失败".to_string());
        let code = if status.as_u16() == 429 {
            StatusCode::TOO_MANY_REQUESTS
        } else {
            StatusCode::UNAUTHORIZED
        };
        return Err((code, Json(json!({ "error": msg }))));
    }

    // 解析 control 响应体
    let control_resp: ControlLoginResponse = serde_json::from_str(&body_text).map_err(|e| {
        tracing::error!(
            "Failed to parse control login response: {} body={}",
            e,
            body_text
        );
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权服务响应解析失败" })),
        )
    })?;

    if !control_resp.success {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "登录失败" })),
        ));
    }

    // 从 Set-Cookie header 提取 auth_token（JWT）
    let token = extract_token_from_cookie(&resp_headers)
        .ok_or_else(|| {
            tracing::error!(
                "Control login success but no auth_token cookie found. Headers: {:?}",
                resp_headers
            );
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": "统一鉴权服务未返回 token" })),
            )
        })?;

    // 用本地共享 JWT_SECRET 校验 token 签名（确认 token 有效 + 提取 exp）
    let mut validation = Validation::new(Algorithm::HS256);
    validation.required_spec_claims.clear();
    validation.validate_exp = true;
    let token_data = decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &validation,
    )
    .map_err(|e| {
        tracing::error!("Token from control failed local validation: {}", e);
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权 token 校验失败" })),
        )
    })?;

    tracing::info!(
        "User '{}' (id={}, role={}) logged in via control unified auth",
        token_data.claims.sub,
        token_data.claims.user_id,
        token_data.claims.role
    );

    Ok(Json(LoginResponse {
        token,
        expires_at: token_data.claims.exp,
    }))
}

/// 从响应头 Set-Cookie 中提取 auth_token 的值
fn extract_token_from_cookie(headers: &reqwest::header::HeaderMap) -> Option<String> {
    for value in headers.get_all(reqwest::header::SET_COOKIE) {
        if let Ok(s) = value.to_str() {
            for part in s.split(';') {
                let part = part.trim();
                if let Some(rest) = part.strip_prefix("auth_token=") {
                    return Some(rest.to_string());
                }
            }
        }
    }
    None
}
