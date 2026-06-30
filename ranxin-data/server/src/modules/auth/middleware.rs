use axum::{extract::State, middleware::Next, response::Response};
use tower_cookies::Cookies;

use crate::{error::AppError, AppState};

use super::service;

/// 鉴权中间件：校验 cookie 中的 JWT，并把 AuthUser 写入 extensions
pub async fn auth_middleware(
    State(state): State<AppState>,
    mut req: axum::extract::Request,
    next: Next,
) -> Result<Response, AppError> {
    let path = req.uri().path();
    // 健康检查与登录相关接口放行（注意：此处已是 /api nest 后的内部路径）
    if path == "/health" || path.starts_with("/auth/") {
        return Ok(next.run(req).await);
    }

    let cookies = req
        .extensions()
        .get::<Cookies>()
        .cloned()
        .ok_or_else(|| AppError::Internal("Cookie manager 未初始化".to_string()))?;
    let token = cookies.get("auth_token").map(|c| c.value().to_string());
    let user = service::verify_token(&state.config, token)?;
    req.extensions_mut().insert(user);
    Ok(next.run(req).await)
}
