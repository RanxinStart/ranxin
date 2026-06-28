use serde::{Deserialize, Serialize};

/// 登录请求
#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

/// 已认证用户信息
#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    pub username: String,
}

/// JWT claims
#[derive(Debug, Serialize, Deserialize)]
pub struct AuthClaims {
    pub sub: String,
    pub exp: usize,
}
