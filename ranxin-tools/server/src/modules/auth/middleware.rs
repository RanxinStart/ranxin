use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::Next,
    response::Response,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};

use crate::AppState;

/// JWT Claims 结构体，用于解码 token 载荷。
#[derive(serde::Deserialize)]
struct Claims {
    sub: String,
    exp: usize,
}

/// 鉴权中间件：校验 Authorization header 中的 Bearer JWT token。
///
/// - `/api/health` 端点豁免
/// - `jwt_secret` 为空时跳过校验并 warn（开发模式兼容）
/// - token 缺失或校验失败返回 401
pub async fn require_auth(
    state: State<AppState>,
    req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    // /api/health 端点豁免
    if req.uri().path() == "/api/health" {
        return Ok(next.run(req).await);
    }

    // jwt_secret 为空时跳过校验（开发模式）
    if state.config.jwt_secret.is_empty() {
        tracing::warn!("JWT_SECRET 未配置，跳过鉴权（开发模式）");
        return Ok(next.run(req).await);
    }

    // 提取 Bearer token
    let token = req
        .headers()
        .get("authorization")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .ok_or(StatusCode::UNAUTHORIZED)?;

    // 验证 JWT
    decode::<Claims>(
        token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &Validation::new(Algorithm::HS256),
    )
    .map_err(|_| StatusCode::UNAUTHORIZED)?;

    Ok(next.run(req).await)
}
