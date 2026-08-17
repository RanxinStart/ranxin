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

/// 当前请求身份，由鉴权中间件注入 Request extensions。
///
/// 判定见 `middleware::require_auth` 的鉴权策略：
/// - 应用白名单内（tools 默认公开）：未携带有效 token 时降级为 `CurrentUser::Public`，
///   所有工具数据默认归属公共用户；携带有效 token 时为 `CurrentUser::User`。
/// - 单独接口鉴权 / 非白名单应用：必须携带有效 token，否则 401。
///
/// 此身份仅作用于 ranxin-tools 自身，不参与其他子系统（control/data/view 等）的控制台鉴权。
#[derive(Debug, Clone)]
#[allow(dead_code)]
pub enum CurrentUser {
    /// 公共用户：未登录/无效 token 时降级使用，所有工具数据默认归属此处
    Public,
    /// 已登录用户（来自 control 统一签发的 JWT）
    User { user_id: i32, username: String, role: String },
}
