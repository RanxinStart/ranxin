use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::json;
use tower_cookies::{
    cookie::{SameSite, time::Duration},
    Cookie, Cookies,
};

use crate::{error::AppError, state::AppState};

use super::model::LoginRequest;
use super::service;

const TOKEN_COOKIE: &str = "auth_token";

/// 鉴权模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/me", get(me))
}

async fn login(
    State(state): State<AppState>,
    cookies: Cookies,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, AppError> {
    let username = req.username.trim().to_string();
    let key = (client_ip(&headers), username.clone());

    if state.rate_limiter.is_locked(&key).await {
        return Err(AppError::TooManyRequests(
            "登录尝试过多，请 15 分钟后再试".to_string(),
        ));
    }

    if !service::verify_password(&state.config, &req) {
        state.rate_limiter.record_failure(&key).await;
        return Err(AppError::Unauthorized("账号或密码错误".to_string()));
    }

    state.rate_limiter.reset(&key).await;

    let token = service::create_token(&state.config, &username)?;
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
            "data": { "username": username }
        })),
    ))
}

/// 从网关/反向代理头部中提取真实客户端 IP
fn client_ip(headers: &HeaderMap) -> String {
    headers
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string())
        .or_else(|| {
            headers
                .get("X-Real-IP")
                .and_then(|v| v.to_str().ok())
                .map(|s| s.trim().to_string())
        })
        .unwrap_or_else(|| "unknown".to_string())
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
