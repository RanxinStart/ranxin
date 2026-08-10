use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// 登录请求
#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

/// 已认证用户信息（从 JWT 解析，注入到 request extensions）
#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    pub user_id: i32,
    pub username: String,
    pub role: String,
}

/// JWT claims
#[derive(Debug, Serialize, Deserialize)]
pub struct AuthClaims {
    /// 用户名（subject）
    pub sub: String,
    /// 真实用户 ID
    pub user_id: i32,
    /// 角色（super_admin / admin / viewer）
    pub role: String,
    /// JWT 唯一标识（用于黑名单）
    pub jti: String,
    /// 过期时间（UNIX 时间戳，秒）
    pub exp: usize,
    /// 签发者
    pub iss: String,
}

/// 数据库用户实体
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct User {
    pub id: i32,
    pub username: String,
    pub password_hash: String,
    pub role: String,
    pub is_active: bool,
    pub last_login_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// /verify 端点响应
#[derive(Debug, Serialize)]
pub struct VerifyResponse {
    pub valid: bool,
    pub user_id: Option<i32>,
    pub username: Option<String>,
    pub role: Option<String>,
}

/// 登录成功后返回给前端的数据
#[derive(Debug, Serialize)]
pub struct LoginData {
    pub user_id: i32,
    pub username: String,
    pub role: String,
}
