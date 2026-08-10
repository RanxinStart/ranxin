use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::json;
use tower_cookies::{
    cookie::{time::Duration, SameSite},
    Cookie, Cookies,
};

use crate::{error::AppError, AppState};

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
    let ip = service::client_ip(&headers);
    // 限流键：IP + 用户名双维度，防止针对单用户的暴力枚举
    let rate_limit_key = format!("{}:{}", ip, req.username.trim());
    if !state.rate_limiter.is_allowed(&rate_limit_key).await {
        return Err(AppError::TooManyRequests("登录尝试过于频繁，请 15 分钟后再试".to_string()));
    }

    if !service::verify_password(&state.config, &req) {
        return Err(AppError::Unauthorized("账号或密码错误".to_string()));
    }

    let username = req.username.trim().to_string();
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
