use super::{
    model::{Login, User},
    service,
};
use crate::{
    error::{Error, Result},
    state::AppState,
};
use axum::{
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    Extension, Json,
};

pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(login): Json<Login>,
) -> Result<impl IntoResponse> {
    let (user, cookie) = service::login(&state, login, headers).await?;
    Ok(([(header::SET_COOKIE, cookie)], Json(user)))
}

pub async fn me(Extension(user): Extension<User>) -> Json<User> {
    Json(user)
}

pub async fn logout(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> Result<impl IntoResponse> {
    let token = service::token(&headers)
        .ok_or_else(|| Error(StatusCode::UNAUTHORIZED, "需要登录".into()))?;
    let response = state
        .http
        .post(format!("{}/api/auth/logout", state.config.control_url))
        .header(header::COOKIE, format!("auth_token={token}"))
        .send()
        .await
        .map_err(|_| Error::unavailable("统一鉴权服务不可用"))?;
    if !response.status().is_success() {
        return Err(Error::unavailable("统一鉴权服务无法撤销会话"));
    }
    Ok((
        [(
            header::SET_COOKIE,
            "auth_token=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
        )],
        StatusCode::NO_CONTENT,
    ))
}
