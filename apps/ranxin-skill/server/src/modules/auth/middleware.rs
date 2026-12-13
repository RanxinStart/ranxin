use super::{model::User, service};
use crate::{
    error::{Error, Result},
    state::AppState,
};
use axum::{
    extract::{Request, State},
    http::{header, Method, StatusCode},
    middleware::Next,
    response::Response,
};

pub async fn require_auth(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response> {
    let policy = &state.config.policy;
    let path = request.uri().path();
    if policy
        .exempt_paths
        .iter()
        .any(|rule| matches_path(path, rule))
    {
        return Ok(next.run(request).await);
    }
    let user =
        service::token(request.headers()).and_then(|token| service::user(&state, token).ok());
    if let Some(user) = user {
        if request.method() != Method::GET
            && request.method() != Method::HEAD
            && request.headers().get(header::AUTHORIZATION).is_none()
            && request
                .headers()
                .get("sec-fetch-site")
                .is_some_and(|site| site != "same-origin")
        {
            return Err(Error(StatusCode::FORBIDDEN, "请求来源无效".into()));
        }
        // Ask the central authority to honor logout and revocation for both browser and MCP sessions.
        let token = service::token(request.headers()).expect("resolved token");
        let response = state
            .http
            .get(format!("{}/api/auth/verify", state.config.control_url))
            .bearer_auth(token)
            .send()
            .await
            .map_err(|_| Error::unavailable("统一鉴权服务不可用"))?;
        let result: serde_json::Value = response
            .json()
            .await
            .map_err(|_| Error::unavailable("统一鉴权服务响应无效"))?;
        if result["data"]["valid"] != true {
            return Err(Error(StatusCode::UNAUTHORIZED, "登录已失效".into()));
        }
        request.extensions_mut().insert(user);
    } else if policy
        .secured_paths
        .iter()
        .any(|rule| matches_path(path, rule))
        || !policy.public_apps.contains(&policy.app_name)
    {
        return Err(Error(StatusCode::UNAUTHORIZED, "需要登录".into()));
    }
    Ok(next.run(request).await)
}

pub fn require_editor(user: &User) -> Result<()> {
    if matches!(user.role.as_str(), "admin" | "super_admin") {
        Ok(())
    } else {
        Err(Error(StatusCode::FORBIDDEN, "需要管理员权限".into()))
    }
}

pub fn require_publisher(user: &User) -> Result<()> {
    if user.role == "super_admin" {
        Ok(())
    } else {
        Err(Error(StatusCode::FORBIDDEN, "需要超级管理员权限".into()))
    }
}

fn matches_path(path: &str, rule: &str) -> bool {
    if let Some(prefix) = rule.strip_suffix('*') {
        path.starts_with(prefix)
    } else if rule.ends_with('/') {
        path.starts_with(rule)
    } else {
        path == rule
    }
}
