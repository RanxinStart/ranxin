use actix_web::{web, HttpRequest, HttpResponse};
use serde::Deserialize;

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::jwt;
use crate::modules::auth::RateLimiter;

use super::model::{LoginRequest, LoginResponse};
use super::service::extract_ip;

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

/// 登录 handler：代理调用 ranxin-control 统一鉴权中心
///
/// 不再查询本地 users 表，而是将凭证转发给 control 的 /api/auth/login。
/// control 验证成功后通过 Set-Cookie 返回 auth_token（JWT），
/// 本服务从响应头提取 token，转成前端期望的 {token, expires_at} 格式返回。
///
/// 这样可以保证：
/// - control 的 super_admin 账号可登录本服务
/// - 在 control 创建的任何账号都可登录本服务
/// - 用户管理统一在 control 完成
pub async fn login(
    req: HttpRequest,
    body: web::Json<LoginRequest>,
    config: web::Data<Config>,
    rate_limiter: web::Data<RateLimiter>,
) -> Result<HttpResponse, AppError> {
    // IP + 用户名双维度限流
    let ip = extract_ip(&req);
    let rate_key = format!("{}:{}", ip, body.username);
    rate_limiter
        .check_and_record(&rate_key)
        .map_err(AppError::TooManyRequests)?;

    // 调用 control 统一鉴权登录 API
    let client = reqwest::Client::new();
    let control_login_url = format!("{}/api/auth/login", config.control_url.trim_end_matches('/'));

    let resp = client
        .post(&control_login_url)
        .json(&serde_json::json!({
            "username": body.username,
            "password": body.password,
        }))
        .send()
        .await
        .map_err(|e| {
            log::error!("Failed to call control login API: {}", e);
            AppError::Internal("统一鉴权服务不可用".to_string())
        })?;

    let status = resp.status();
    let headers = resp.headers().clone();
    let body_text = resp.text().await.map_err(|e| {
        log::error!("Failed to read control login response: {}", e);
        AppError::Internal("统一鉴权服务响应异常".to_string())
    })?;

    // control 登录失败（401 凭证错误 / 429 限流等）
    if !status.is_success() {
        let control_resp: ControlLoginResponse = serde_json::from_str(&body_text).unwrap_or_else(|_| {
            ControlLoginResponse {
                success: false,
                data: None,
                error: Some("统一鉴权服务返回非 JSON 响应".to_string()),
            }
        });
        let msg = control_resp.error.unwrap_or_else(|| "登录失败".to_string());
        if status.as_u16() == 429 {
            return Err(AppError::TooManyRequests(msg));
        }
        return Err(AppError::Unauthorized(msg));
    }

    // 解析 control 响应体
    let control_resp: ControlLoginResponse = serde_json::from_str(&body_text).map_err(|e| {
        log::error!("Failed to parse control login response: {} body={}", e, body_text);
        AppError::Internal("统一鉴权服务响应解析失败".to_string())
    })?;

    if !control_resp.success {
        return Err(AppError::Unauthorized("登录失败".to_string()));
    }

    // 从 Set-Cookie header 提取 auth_token（JWT）
    let token = extract_token_from_cookie(&headers)
        .ok_or_else(|| {
            log::error!("Control login success but no auth_token cookie found. Headers: {:?}", headers);
            AppError::Internal("统一鉴权服务未返回 token".to_string())
        })?;

    // 解析 JWT 获取 exp（过期时间戳）
    let claims = jwt::validate_token(&token, &config.jwt_secret)
        .map_err(|e| {
            log::error!("Token from control failed local validation: {}", e);
            AppError::Internal("统一鉴权 token 校验失败".to_string())
        })?;

    log::info!(
        "User '{}' (id={}, role={}) logged in via control unified auth",
        claims.sub,
        claims.user_id,
        claims.role
    );

    Ok(HttpResponse::Ok().json(LoginResponse {
        token,
        expires_at: claims.exp,
    }))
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
