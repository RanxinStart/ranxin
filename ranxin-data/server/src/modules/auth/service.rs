use axum::http::HeaderMap;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use subtle::ConstantTimeEq;

use crate::{config::Config, error::AppError};

use super::model::{AuthClaims, AuthUser, LoginRequest};

/// 校验账号密码（恒定时间比较，降低时序攻击风险）
pub fn verify_password(config: &Config, req: &LoginRequest) -> bool {
    let user_eq = req
        .username
        .as_bytes()
        .ct_eq(config.auth_user.as_bytes())
        .unwrap_u8();
    let pass_eq = req
        .password
        .as_bytes()
        .ct_eq(config.auth_password.as_bytes())
        .unwrap_u8();
    (user_eq & pass_eq) == 1
}

/// 签发 JWT
pub fn create_token(config: &Config, username: &str) -> Result<String, AppError> {
    let exp = (Utc::now() + Duration::hours(24)).timestamp() as usize;
    let claims = AuthClaims {
        sub: username.to_string(),
        exp,
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(config.jwt_secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("JWT 生成失败: {}", e)))
}

/// 校验 JWT 并返回用户
pub fn verify_token(config: &Config, token: Option<String>) -> Result<AuthUser, AppError> {
    let token = token.ok_or_else(|| AppError::Unauthorized("请先登录".to_string()))?;
    let token_data = decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(config.jwt_secret.as_bytes()),
        &Validation::default(),
    )
    .map_err(|e| AppError::Unauthorized(format!("Token 无效: {}", e)))?;
    Ok(AuthUser {
        username: token_data.claims.sub,
    })
}

/// 从请求头中提取真实客户端 IP
///
/// 优先使用 Nginx 等可信代理设置的 X-Real-IP，降低 X-Forwarded-For 被客户端伪造的风险。
/// 本地开发无代理时返回 "unknown"。
pub fn client_ip(headers: &HeaderMap) -> String {
    headers
        .get("x-real-ip")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .or_else(|| {
            headers
                .get("x-forwarded-for")
                .and_then(|v| v.to_str().ok())
                .and_then(|s| s.split(',').next())
                .map(|s| s.trim().to_string())
        })
        .unwrap_or_else(|| "unknown".to_string())
}
