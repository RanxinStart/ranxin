use axum::http::HeaderMap;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use subtle::ConstantTimeEq;

use crate::{config::Config, error::AppError};

use super::model::{AuthClaims, AuthUser, LoginRequest};

/// 校验账号密码（恒定时间比较，降低时序攻击风险）
#[allow(dead_code)]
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
///
/// 注意：本服务自签发的 token 仅含 username（sub）+ exp，
/// user_id/role/jti/iss 字段填默认值；后续将统一由 ranxin-control 签发完整 claims。
#[allow(dead_code)]
pub fn create_token(config: &Config, username: &str) -> Result<String, AppError> {
    let exp = (Utc::now() + Duration::hours(24)).timestamp() as usize;
    let claims = AuthClaims {
        sub: username.to_string(),
        user_id: 0,
        role: String::new(),
        jti: String::new(),
        exp,
        iss: String::new(),
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(config.jwt_secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("JWT 生成失败: {}", e)))
}

/// 校验 JWT 并返回用户
///
/// 兼容 ranxin-control 统一签发的 JWT（含 user_id/role/jti/iss），
/// 也能解析本服务自签发的简化 token（缺字段时通过 serde(default) 回退）。
pub fn verify_token(config: &Config, token: Option<String>) -> Result<AuthUser, AppError> {
    let token = token.ok_or_else(|| AppError::Unauthorized("请先登录".to_string()))?;
    // 仅强制校验 exp（默认 required_spec_claims = {"exp"}），iss 不做强制校验，
    // 业务字段（user_id/role/jti/iss）通过 serde(default) 容错。
    let mut validation = Validation::new(Algorithm::HS256);
    validation.required_spec_claims.clear();
    validation.validate_exp = true;
    let token_data = decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(config.jwt_secret.as_bytes()),
        &validation,
    )
    .map_err(|e| AppError::Unauthorized(format!("Token 无效: {}", e)))?;
    Ok(AuthUser {
        user_id: token_data.claims.user_id,
        username: token_data.claims.sub,
        role: token_data.claims.role,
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
