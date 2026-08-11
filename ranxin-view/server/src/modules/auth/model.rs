use serde::{Deserialize, Serialize};

/// JWT Claims 结构体，兼容 ranxin-control 统一签发的格式。
///
/// 统一 claims：`{ sub, user_id, role, jti, exp, iss }`。
/// 非关键字段使用 `#[serde(default)]`，以便兼容旧格式 token 或本服务自签发的简化 token。
#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    /// 用户名
    pub sub: String,
    /// 真实用户 ID（control 统一签发；本服务自签发时填 0）
    #[serde(default)]
    pub user_id: i32,
    /// 角色：super_admin / admin / viewer
    pub role: String,
    /// JWT 唯一标识
    #[serde(default)]
    pub jti: String,
    /// 过期时间戳
    pub exp: usize,
    /// 签发者
    #[serde(default)]
    pub iss: String,
}

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub expires_at: usize,
}
