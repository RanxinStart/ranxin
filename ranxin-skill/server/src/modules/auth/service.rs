use crate::{
    error::{Error, Result},
    state::AppState,
};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};

use super::model::{Login, User};

pub fn user(state: &AppState, token: &str) -> Result<User> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.set_issuer(&[&state.config.jwt_issuer]);
    let user = decode::<User>(
        token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &validation,
    )
    .map_err(|_| Error(StatusCode::UNAUTHORIZED, "登录已失效".into()))?
    .claims;
    if user.user_id <= 0
        || user.jti.is_empty()
        || !matches!(user.role.as_str(), "super_admin" | "admin" | "viewer")
    {
        return Err(Error(StatusCode::UNAUTHORIZED, "无效的用户身份".into()));
    }
    Ok(user)
}

pub fn token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
        .or_else(|| {
            headers
                .get_all(header::COOKIE)
                .iter()
                .filter_map(|value| value.to_str().ok())
                .flat_map(|value| value.split(';'))
                .find_map(|pair| pair.trim().strip_prefix("auth_token="))
        })
}

pub async fn login(
    state: &AppState,
    login: Login,
    headers: HeaderMap,
) -> Result<(User, HeaderValue)> {
    let mut request = state
        .http
        .post(format!("{}/api/auth/login", state.config.control_url))
        .json(&login);
    if headers
        .get("sec-fetch-site")
        .is_some_and(|site| site != "same-origin")
    {
        return Err(Error(StatusCode::FORBIDDEN, "登录请求来源无效".into()));
    }
    if let Some(ip) = headers.get("x-real-ip") {
        request = request.header("X-Real-IP", ip);
    }
    let response = request
        .send()
        .await
        .map_err(|_| Error::unavailable("统一鉴权服务不可用"))?;
    match response.status() {
        StatusCode::OK => (),
        StatusCode::UNAUTHORIZED => {
            return Err(Error(StatusCode::UNAUTHORIZED, "账号或密码错误".into()))
        }
        StatusCode::TOO_MANY_REQUESTS => {
            return Err(Error(StatusCode::TOO_MANY_REQUESTS, "登录尝试过多".into()))
        }
        _ => return Err(Error::unavailable("统一鉴权服务不可用")),
    }
    let token = response
        .headers()
        .get_all(header::SET_COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .filter_map(|value| value.split(';').next())
        .find_map(|value| value.strip_prefix("auth_token="))
        .ok_or_else(|| Error::unavailable("统一鉴权服务未返回会话"))?;
    let user = user(state, token)?;
    let seconds = user
        .exp
        .saturating_sub(chrono::Utc::now().timestamp() as u64);
    let cookie = HeaderValue::from_str(&format!(
        "auth_token={token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age={seconds}"
    ))
    .map_err(|_| Error::unavailable("无法建立会话"))?;
    Ok((user, cookie))
}
