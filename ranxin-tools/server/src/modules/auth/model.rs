use serde::{Deserialize, Serialize};

/// 登录请求
#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

/// 登录响应（返回 JWT token + 过期时间戳）
#[derive(Debug, Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub expires_at: usize,
}

/// control 登录 API 的响应体
#[derive(Debug, Deserialize)]
pub struct ControlLoginResponse {
    pub success: bool,
    #[allow(dead_code)]
    pub data: Option<ControlUserData>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
#[allow(dead_code)]
pub struct ControlUserData {
    pub user_id: i32,
    pub username: String,
    pub role: String,
}

/// JWT Claims，兼容 ranxin-control 统一签发的格式
#[derive(Debug, Serialize, Deserialize)]
pub struct AuthClaims {
    pub sub: String,
    #[serde(default)]
    pub user_id: i32,
    #[serde(default)]
    pub role: String,
    #[serde(default)]
    pub jti: String,
    pub exp: usize,
    #[serde(default)]
    pub iss: String,
}
