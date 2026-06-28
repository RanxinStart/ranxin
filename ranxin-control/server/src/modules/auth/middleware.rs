use axum::{extract::State, middleware::Next, request::Request, response::Response};
use tower_cookies::Cookies;

use crate::{error::AppError, state::AppState};

use super::service;

/// 鉴权中间件：校验 cookie 中的 JWT，并把 AuthUser 写入 extensions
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
    let user = service::verify_token(&state.config, token)?;
    req.extensions_mut().insert(user);
    Ok(next.run(req).await)
}
