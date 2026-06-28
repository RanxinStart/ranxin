use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};

use crate::{config::Config, error::AppError};

use super::model::{AuthClaims, AuthUser, LoginRequest};

/// 校验账号密码
pub fn verify_password(config: &Config, req: &LoginRequest) -> bool {
    req.username == config.admin_user && req.password == config.admin_password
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
