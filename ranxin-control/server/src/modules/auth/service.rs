use chrono::{DateTime, Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use sqlx::PgPool;

use crate::{config::Config, error::AppError};

use super::model::{AuthClaims, AuthUser, User};

/// 校验账号密码（bcrypt 恒定时间比较）
///
/// 从 DB 查询 users 表，使用 bcrypt::verify 校验密码。
/// 返回 Some(User) 表示认证通过；None 表示用户不存在或密码错误。
pub async fn verify_password(
    pool: &PgPool,
    username: &str,
    password: &str,
) -> Result<Option<User>, AppError> {
    let user: Option<User> = sqlx::query_as::<_, User>(
        "SELECT * FROM users WHERE username = $1 AND is_active = true",
    )
    .bind(username)
    .fetch_optional(pool)
    .await?;

    let Some(user) = user else {
        return Ok(None);
    };

    // bcrypt::verify 内部已是恒定时间比较
    let ok = bcrypt::verify(password, &user.password_hash).unwrap_or(false);
    if ok {
        Ok(Some(user))
    } else {
        Ok(None)
    }
}

/// 签发 JWT（含 jti 用于黑名单）
///
/// 返回 (token, jti)：jti 需要由调用方决定是否立即写入黑名单。
pub fn create_token(config: &Config, user: &User) -> Result<(String, String), AppError> {
    let jti = uuid::Uuid::new_v4().to_string();
    let exp = (Utc::now() + Duration::hours(config.jwt_expiry_hours)).timestamp() as usize;
    let claims = AuthClaims {
        sub: user.username.clone(),
        user_id: user.id,
        role: user.role.clone(),
        jti: jti.clone(),
        exp,
        iss: config.jwt_issuer.clone(),
    };
    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(config.jwt_secret.as_bytes()),
    )
    .map_err(|e| AppError::Internal(format!("JWT 生成失败: {}", e)))?;
    Ok((token, jti))
}

/// 校验 JWT 签名与过期（不查黑名单，高性能本地校验）
///
/// 黑名单检查由调用方（middleware / verify handler）按需调用 `is_blacklisted`。
pub fn verify_token(config: &Config, token: Option<String>) -> Result<AuthClaims, AppError> {
    let token = token.ok_or_else(|| AppError::Unauthorized("请先登录".to_string()))?;
    let token_data = decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(config.jwt_secret.as_bytes()),
        &Validation::default(),
    )
    .map_err(|e| AppError::Unauthorized(format!("Token 无效: {}", e)))?;
    Ok(token_data.claims)
}

/// 检查 jti 是否在黑名单中
pub async fn is_blacklisted(pool: &PgPool, jti: &str) -> Result<bool, AppError> {
    let row: Option<(i32,)> = sqlx::query_as("SELECT 1 FROM token_blacklist WHERE jti = $1 LIMIT 1")
        .bind(jti)
        .fetch_optional(pool)
        .await?;
    Ok(row.is_some())
}

/// 将 token 加入黑名单（用于 logout）
pub async fn blacklist_token(
    pool: &PgPool,
    jti: &str,
    user_id: i32,
    expires_at: DateTime<Utc>,
) -> Result<(), AppError> {
    sqlx::query(
        r#"
        INSERT INTO token_blacklist (jti, user_id, expires_at)
        VALUES ($1, $2, $3)
        ON CONFLICT (jti) DO NOTHING
        "#,
    )
    .bind(jti)
    .bind(user_id)
    .bind(expires_at)
    .execute(pool)
    .await?;
    Ok(())
}

/// 记录登录日志
///
/// user_id 在用户不存在时为 None（DB 字段允许 NULL）。
#[allow(clippy::too_many_arguments)]
pub async fn record_login_log(
    pool: &PgPool,
    user_id: Option<i32>,
    username: &str,
    ip: &str,
    user_agent: Option<&str>,
    success: bool,
    failure_reason: Option<&str>,
) -> Result<(), AppError> {
    sqlx::query(
        r#"
        INSERT INTO login_logs (user_id, username, ip, user_agent, success, failure_reason)
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(user_id)
    .bind(username)
    .bind(ip)
    .bind(user_agent)
    .bind(success)
    .bind(failure_reason)
    .execute(pool)
    .await?;
    Ok(())
}

/// 更新用户最近登录时间
pub async fn update_last_login(pool: &PgPool, user_id: i32) -> Result<(), AppError> {
    sqlx::query("UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1")
        .bind(user_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// 从 AuthClaims 构造 AuthUser（用于注入 request extensions）
pub fn claims_to_user(claims: &AuthClaims) -> AuthUser {
    AuthUser {
        user_id: claims.user_id,
        username: claims.sub.clone(),
        role: claims.role.clone(),
    }
}
