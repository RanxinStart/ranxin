use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;
use tower_cookies::{
    cookie::{time::Duration, SameSite},
    Cookie, Cookies,
};

use crate::{error::AppError, AppState};

use super::model::LoginRequest;
use super::service;

const TOKEN_COOKIE: &str = "auth_token";

/// control 登录 API 的响应体
#[derive(Debug, Deserialize)]
struct ControlLoginResponse {
    success: bool,
    #[allow(dead_code)]
    data: Option<ControlUserData>,
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
struct ControlUserData {
    user_id: i32,
    username: String,
    role: String,
}

/// 鉴权模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/me", get(me))
}

/// 登录 handler：代理调用 ranxin-control 统一鉴权中心
///
/// 不再查询本地 auth_user/auth_password，而是将凭证转发给 control 的 /api/auth/login。
/// control 验证成功后通过 Set-Cookie 返回 auth_token（JWT），
/// 本服务从响应头提取 token，用本地共享 JWT_SECRET 校验签名后设置本地 cookie。
///
/// 这样可以保证：
/// - control 的 super_admin 账号可登录本服务
/// - 在 control 创建的任何账号都可登录本服务
/// - 用户管理统一在 control 完成
async fn login(
    State(state): State<AppState>,
    cookies: Cookies,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, AppError> {
    let ip = service::client_ip(&headers);
    // 限流键：IP + 用户名双维度，防止针对单用户的暴力枚举
    let rate_limit_key = format!("{}:{}", ip, req.username.trim());
    if !state.rate_limiter.is_allowed(&rate_limit_key).await {
        return Err(AppError::TooManyRequests("登录尝试过于频繁，请 15 分钟后再试".to_string()));
    }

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
            AppError::Internal("统一鉴权服务不可用".to_string())
        })?;

    let status = resp.status();
    let resp_headers = resp.headers().clone();
    let body_text = resp.text().await.map_err(|e| {
        tracing::error!("Failed to read control login response: {}", e);
        AppError::Internal("统一鉴权服务响应异常".to_string())
    })?;

    // control 登录失败（401 凭证错误 / 429 限流等）
    if !status.is_success() {
        let control_resp: ControlLoginResponse = serde_json::from_str(&body_text)
            .unwrap_or_else(|_| ControlLoginResponse {
                success: false,
                data: None,
                error: Some("统一鉴权服务返回非 JSON 响应".to_string()),
            });
        let msg = control_resp.error.unwrap_or_else(|| "登录失败".to_string());
        if status.as_u16() == 429 {
            return Err(AppError::TooManyRequests(msg));
        }
        return Err(AppError::Unauthorized(msg));
    }

    // 解析 control 响应体
    let control_resp: ControlLoginResponse = serde_json::from_str(&body_text).map_err(|e| {
        tracing::error!(
            "Failed to parse control login response: {} body={}",
            e,
            body_text
        );
        AppError::Internal("统一鉴权服务响应解析失败".to_string())
    })?;

    if !control_resp.success {
        return Err(AppError::Unauthorized("登录失败".to_string()));
    }

    // 从 Set-Cookie header 提取 auth_token（JWT）
    let token = extract_token_from_cookie(&resp_headers)
        .ok_or_else(|| {
            tracing::error!(
                "Control login success but no auth_token cookie found. Headers: {:?}",
                resp_headers
            );
            AppError::Internal("统一鉴权服务未返回 token".to_string())
        })?;

    // 用本地共享 JWT_SECRET 校验 token 签名（确认 token 有效）
    let user = service::verify_token(&state.config, Some(token.clone()))?;

    tracing::info!(
        "User '{}' (id={}, role={}) logged in via control unified auth",
        user.username,
        user.user_id,
        user.role
    );

    // 设置本地 cookie
    let cookie = Cookie::build((TOKEN_COOKIE, token))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(Duration::hours(24));
    cookies.add(cookie.into());

    Ok((
        StatusCode::OK,
        Json(json!({
            "success": true,
            "data": { "username": user.username }
        })),
    ))
}

/// 从响应头 Set-Cookie 中提取 auth_token 的值
fn extract_token_from_cookie(headers: &reqwest::header::HeaderMap) -> Option<String> {
    for value in headers.get_all(reqwest::header::SET_COOKIE) {
        if let Ok(s) = value.to_str() {
            // 格式：auth_token=eyJ...; Path=/; HttpOnly; ...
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

async fn logout(cookies: Cookies) -> impl IntoResponse {
    let cookie = Cookie::build((TOKEN_COOKIE, ""))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(Duration::seconds(0));
    cookies.add(cookie.into());

    Json(json!({ "success": true }))
}

async fn me(
    State(state): State<AppState>,
    cookies: Cookies,
) -> Result<impl IntoResponse, AppError> {
    let token = cookies.get(TOKEN_COOKIE).map(|c| c.value().to_string());
    let user = service::verify_token(&state.config, token)?;
    Ok(Json(json!({ "success": true, "data": user })))
}
