use axum::{
    extract::{Request, State},
    http::StatusCode,
    middleware::Next,
    response::Response,
};
use tower_cookies::Cookies;

use crate::{error::AppError, state::AppState};

use super::{model::AuthUser, service};

/// 鉴权中间件：校验 cookie 中的 JWT，并把 AuthUser 写入 extensions
///
/// 流程：
/// 1. 从 cookie 提取 auth_token
/// 2. 本地校验 JWT 签名 + 过期（verify_token）
/// 3. 查询 token_blacklist，若 jti 已被吊销则拒绝
/// 4. 构造 AuthUser 注入 request extensions
pub async fn auth_middleware(
    State(state): State<AppState>,
    mut req: Request,
    next: Next,
) -> Result<Response, AppError> {
    let cookies = req
        .extensions()
        .get::<Cookies>()
        .cloned()
        .ok_or_else(|| AppError::Internal("Cookie manager 未初始化".to_string()))?;
    let token = cookies.get("auth_token").map(|c| c.value().to_string());
    let claims = service::verify_token(&state.config, token)?;

    // 检查 token 是否已被吊销（logout 后写入黑名单）
    if service::is_blacklisted(&state.pool, &claims.jti).await? {
        return Err(AppError::Unauthorized("Token 已失效".to_string()));
    }

    let user = service::claims_to_user(&claims);
    req.extensions_mut().insert(user);
    Ok(next.run(req).await)
}

/// 角色检查 helper：要求当前请求用户为 super_admin
///
/// 返回 Ok(()) 表示通过；Err(StatusCode) 表示未登录 (401) 或权限不足 (403)。
///
/// 当前 handler 内联检查 role 字段更直观，此 helper 保留供未来中间件式调用。
#[allow(dead_code)]
pub fn require_super_admin(req: &Request) -> Result<(), StatusCode> {
    let user = req
        .extensions()
        .get::<AuthUser>()
        .ok_or(StatusCode::UNAUTHORIZED)?;
    if user.role != "super_admin" {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}
