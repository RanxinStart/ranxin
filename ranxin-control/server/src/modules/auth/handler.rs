use axum::{
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use chrono::{TimeZone, Utc};
use serde::Deserialize;
use serde_json::json;
use tower_cookies::{
    cookie::{SameSite, time::Duration},
    Cookie, Cookies,
};

use crate::{error::AppError, state::AppState};

use super::model::{LoginData, LoginRequest, VerifyResponse};
use super::service;

const TOKEN_COOKIE: &str = "auth_token";

/// 鉴权模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/login", post(login))
        .route("/logout", post(logout))
        .route("/me", get(me))
        .route("/verify", get(verify))
}

/// 登录处理器
///
/// 流程：
/// 1. 限流检查（IP + 用户名）
/// 2. 从 DB 验证账号密码（bcrypt）
/// 3. 成功：签发 JWT + 更新 last_login_at + 记录登录日志(success=true) + 写 cookie
/// 4. 失败：记录登录日志(success=false) + 累加限流计数 + 返回 401
async fn login(
    State(state): State<AppState>,
    cookies: Cookies,
    headers: HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, AppError> {
    let username = req.username.trim().to_string();
    let ip = client_ip(&headers);
    let user_agent = headers
        .get("user-agent")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());
    let key = (ip.clone(), username.clone());

    // 限流检查
    if state.rate_limiter.is_locked(&key).await {
        // 即使被锁也要记录日志（不暴露锁定状态给前端）
        let _ = service::record_login_log(
            &state.pool,
            None,
            &username,
            &ip,
            user_agent.as_deref(),
            false,
            Some("rate_limited"),
        )
        .await;
        return Err(AppError::TooManyRequests(
            "登录尝试过多，请 15 分钟后再试".to_string(),
        ));
    }

    // 验证账号密码
    let user = service::verify_password(&state.pool, &username, &req.password).await?;

    let Some(user) = user else {
        // 失败：记录日志 + 限流
        state.rate_limiter.record_failure(&key).await;
        let _ = service::record_login_log(
            &state.pool,
            None,
            &username,
            &ip,
            user_agent.as_deref(),
            false,
            Some("invalid_credentials"),
        )
        .await;
        return Err(AppError::Unauthorized("账号或密码错误".to_string()));
    };

    // 成功：签发 token + 更新登录时间 + 记录日志 + 写 cookie
    state.rate_limiter.reset(&key).await;
    let (token, _jti) = service::create_token(&state.config, &user)?;
    let _ = service::update_last_login(&state.pool, user.id).await;
    let _ = service::record_login_log(
        &state.pool,
        Some(user.id),
        &user.username,
        &ip,
        user_agent.as_deref(),
        true,
        None,
    )
    .await;

    let cookie = Cookie::build((TOKEN_COOKIE, token))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(Duration::hours(state.config.jwt_expiry_hours));
    cookies.add(cookie.into());

    let data = LoginData {
        user_id: user.id,
        username: user.username.clone(),
        role: user.role.clone(),
    };
    Ok((
        StatusCode::OK,
        Json(json!({ "success": true, "data": data })),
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

/// 登出处理器
///
/// 从 cookie 提取 token → verify_token 取 jti+user_id+exp → 写入黑名单 → 清 cookie。
/// 即使 token 已失效也会清 cookie，保证前端状态一致。
async fn logout(
    State(state): State<AppState>,
    cookies: Cookies,
) -> Result<impl IntoResponse, AppError> {
    if let Some(token) = cookies.get(TOKEN_COOKIE).map(|c| c.value().to_string()) {
        if let Ok(claims) = service::verify_token(&state.config, Some(token)) {
            let expires_at = Utc
                .timestamp_opt(claims.exp as i64, 0)
                .single()
                .unwrap_or_else(Utc::now);
            let _ = service::blacklist_token(&state.pool, &claims.jti, claims.user_id, expires_at)
                .await;
        }
    }

    let cookie = Cookie::build((TOKEN_COOKIE, ""))
        .path("/")
        .http_only(true)
        .same_site(SameSite::Lax)
        .max_age(Duration::seconds(0));
    cookies.add(cookie.into());

    Ok(Json(json!({ "success": true })))
}

/// /me 端点：返回当前登录用户信息
///
/// /api/auth/* 为公开路由，无 auth_middleware 注入 AuthUser，
/// 因此这里自行从 cookie 校验 token（含黑名单检查）。
async fn me(
    State(state): State<AppState>,
    cookies: Cookies,
) -> Result<impl IntoResponse, AppError> {
    let token = cookies.get(TOKEN_COOKIE).map(|c| c.value().to_string());
    let claims = service::verify_token(&state.config, token)?;

    // 黑名单检查
    if service::is_blacklisted(&state.pool, &claims.jti).await? {
        return Err(AppError::Unauthorized("Token 已失效".to_string()));
    }

    let data = LoginData {
        user_id: claims.user_id,
        username: claims.sub.clone(),
        role: claims.role.clone(),
    };
    Ok(Json(json!({ "success": true, "data": data })))
}

/// /verify 端点：供其他子系统验证 token 有效性
///
/// 支持两种传参方式（优先级从高到低）：
/// 1. Authorization: Bearer <token>
/// 2. ?token=<token>
///
/// 此端点为公开路由（不在 auth_middleware 之后），用于跨子系统 token 校验。
async fn verify(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(query): Query<VerifyQuery>,
) -> Result<impl IntoResponse, AppError> {
    let token = extract_token(&headers, &query);
    let claims = service::verify_token(&state.config, token);

    let resp = match claims {
        Ok(claims) => {
            // 查黑名单
            let blacklisted = service::is_blacklisted(&state.pool, &claims.jti).await?;
            if blacklisted {
                VerifyResponse {
                    valid: false,
                    user_id: None,
                    username: None,
                    role: None,
                }
            } else {
                VerifyResponse {
                    valid: true,
                    user_id: Some(claims.user_id),
                    username: Some(claims.sub),
                    role: Some(claims.role),
                }
            }
        }
        Err(_) => VerifyResponse {
            valid: false,
            user_id: None,
            username: None,
            role: None,
        },
    };

    Ok(Json(json!({ "success": true, "data": resp })))
}

/// /verify 查询参数
#[derive(Debug, Deserialize, Default)]
pub struct VerifyQuery {
    pub token: Option<String>,
}

/// 从 Authorization header 或 query 提取 token
fn extract_token(headers: &HeaderMap, query: &VerifyQuery) -> Option<String> {
    if let Some(t) = &query.token {
        return Some(t.clone());
    }
    headers
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer ").map(|t| t.to_string()))
}
