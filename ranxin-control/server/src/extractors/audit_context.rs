use axum::{extract::FromRequestParts, http::request::Parts};

/// 审计上下文提取器
///
/// 从请求头中提取操作者与客户端 IP：
/// - `X-Operator`：操作者标识（当前无认证阶段由前端或网关传入）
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
            .headers
            .get("x-operator")
            .and_then(|v| v.to_str().ok())
            .map(|s| s.to_string());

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
