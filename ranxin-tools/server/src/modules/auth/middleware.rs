use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::Next,
    response::Response,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};

use crate::AppState;

/// JWT Claims 结构体，用于解码 token 载荷。
///
/// 兼容 ranxin-control 统一签发的 JWT claims 格式：
/// `{ sub, user_id, role, jti, exp, iss }`。
/// 非关键字段使用 `#[serde(default)]`，以便兼容旧格式 token（缺字段时回退默认值）。
#[derive(serde::Deserialize)]
struct Claims {
    /// 用户名
    #[allow(dead_code)]
    sub: String,
    /// 真实用户 ID（control 统一签发；旧 token 缺省时为 0）
    #[serde(default)]
    #[allow(dead_code)]
    user_id: i32,
    /// 角色：super_admin / admin / viewer
    #[serde(default)]
    #[allow(dead_code)]
    role: String,
    /// JWT 唯一标识
    #[serde(default)]
    #[allow(dead_code)]
    jti: String,
    /// 过期时间戳
    #[allow(dead_code)]
    exp: usize,
    /// 签发者
    #[serde(default)]
    #[allow(dead_code)]
    iss: String,
}

/// 鉴权中间件：校验 Authorization header 或 Cookie 中的 JWT token。
///
/// - `/api/health` 和 `/api/auth/*` 端点豁免
/// - `jwt_secret` 为空时跳过校验并 warn（开发模式兼容）
/// - 优先从 `Authorization: Bearer <token>` 提取 token
/// - 回退从 Cookie `auth_token=<token>` 提取（与 ranxin-control cookie 模式兼容）
/// - token 缺失或校验失败返回 401
pub async fn require_auth(
    state: State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let path = req.uri().path();

    // /api/health 和 /api/auth/* 端点豁免
    if path == "/api/health" || path.starts_with("/api/auth/") {
        return Ok(next.run(req).await);
    }

    // jwt_secret 为空时跳过校验（开发模式）
    if state.config.jwt_secret.is_empty() {
        tracing::warn!("JWT_SECRET 未配置，跳过鉴权（开发模式）");
        return Ok(next.run(req).await);
    }

    // 优先从 Authorization: Bearer 提取 token
    let token = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(|s| s.to_string())
        // 回退从 Cookie auth_token 提取
        .or_else(|| {
            req.headers()
                .get("cookie")
                .and_then(|v| v.to_str().ok())
                .and_then(|cookie_header| {
                    cookie_header
                        .split(';')
                        .map(|s| s.trim())
                        .find_map(|part| part.strip_prefix("auth_token=").map(|s| s.to_string()))
                })
        })
        .ok_or(StatusCode::UNAUTHORIZED)?;

    // 验证 JWT
    decode::<Claims>(
        &token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &Validation::new(Algorithm::HS256),
    )
    .map_err(|_| StatusCode::UNAUTHORIZED)?;

    Ok(next.run(req).await)
}
