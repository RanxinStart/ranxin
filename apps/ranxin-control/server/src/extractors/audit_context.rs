use axum::{extract::FromRequestParts, http::request::Parts};

use crate::modules::auth::model::AuthUser;

/// 审计上下文提取器
///
/// 操作者来源优先级：
/// 1. 认证中间件写入 extensions 的 AuthUser
/// 2. 请求头 `X-Operator`（兼容网关透传）
/// - `X-Forwarded-For` / `X-Real-IP`：客户端真实 IP（经 Gateway 反代后保留）
#[derive(Debug, Clone, Default)]
pub struct AuditContext {
    pub operator: Option<String>,
    pub ip_address: Option<String>,
}

impl<S> FromRequestParts<S> for AuditContext
where
    S: Send + Sync,
{
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        let operator = parts
            .extensions
            .get::<AuthUser>()
            .map(|u| u.username.clone())
            .or_else(|| {
                parts
                    .headers
                    .get("x-operator")
                    .and_then(|v| v.to_str().ok())
                    .map(|s| s.to_string())
            });

        let ip_address = parts
            .headers
            .get("x-forwarded-for")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.split(',').next())
            .map(|s| s.trim().to_string())
            .or_else(|| {
                parts
                    .headers
                    .get("x-real-ip")
                    .and_then(|v| v.to_str().ok())
                    .map(|s| s.trim().to_string())
            });

        Ok(Self {
            operator,
            ip_address,
        })
    }
}
