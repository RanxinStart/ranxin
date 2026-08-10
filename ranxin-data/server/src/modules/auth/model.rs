use serde::{Deserialize, Serialize};

/// 登录请求
#[derive(Debug, Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

/// 已认证用户信息（由 middleware 从 JWT claims 解析后注入到 request extensions）
#[derive(Debug, Clone, Serialize)]
pub struct AuthUser {
    /// 真实用户 ID（control 统一签发；旧 token 缺省时为 0）
    pub user_id: i32,
    /// 用户名
    pub username: String,
    /// 角色：super_admin / admin / viewer
    pub role: String,
}

/// JWT claims，兼容 ranxin-control 统一签发的格式。
///
/// 统一 claims：`{ sub, user_id, role, jti, exp, iss }`。
/// 非关键字段使用 `#[serde(default)]`，以便兼容旧格式 token 或本服务自签发的简化 token。
#[derive(Debug, Serialize, Deserialize)]
pub struct AuthClaims {
    /// 用户名
    pub sub: String,
    /// 真实用户 ID（control 统一签发；本服务自签发时填 0）
    #[serde(default)]
    pub user_id: i32,
    /// 角色：super_admin / admin / viewer
    #[serde(default)]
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
