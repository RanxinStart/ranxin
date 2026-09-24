use actix_web::HttpMessage;

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::jwt;
use crate::modules::auth::model::Claims;

/// 统一鉴权入口：优先支持 `X-API-Key` 请求头（供 MCP 服务调用），
/// 否则回退到 Bearer JWT 校验。无论走哪条路径都会把 Claims 写入请求扩展，
/// 供 handler 通过 `actor_of`（读取 `sub`）获取操作者。
///
/// - API Key 路径下 `sub = client_name`，正符合「留痕操作者 = 客户端名」的需求。
/// - JWT 路径下 `sub = 用户名`，保持原有行为。
pub async fn authenticate(req: &actix_web::HttpRequest, config: &Config) -> Result<(), AppError> {
    if req.headers().contains_key("X-API-Key") {
        authenticate_api_key(req, config).await
    } else {
        authenticate_jwt(req, &config.jwt_secret)
    }
}

/// 校验 `X-API-Key`：调用 ranxin-control 统一鉴权中心的 `/api/api-keys/verify`，
/// 校验通过后把 `Claims { sub: client_name, role: api_key }` 写入请求扩展。
async fn authenticate_api_key(
    req: &actix_web::HttpRequest,
    config: &Config,
) -> Result<(), AppError> {
    let api_key = req
        .headers()
        .get("X-API-Key")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Missing X-API-Key header".to_string()))?;

    let client_name =
        verify_api_key_at_control(&config.control_url, api_key, forwarded_ip(req)).await?;

    let claims = Claims {
        sub: client_name,
        user_id: 0,
        role: "api_key".to_string(),
        jti: String::new(),
        exp: 0,
        iss: String::new(),
    };
    req.extensions_mut().insert(claims);
    Ok(())
}

fn forwarded_ip(req: &actix_web::HttpRequest) -> Option<String> {
    req.headers()
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| req.peer_addr().map(|p| p.ip().to_string()))
}

async fn verify_api_key_at_control(
    control_url: &str,
    api_key: &str,
    forwarded: Option<String>,
) -> Result<String, AppError> {
    // 为 verify 调用设置超时，避免 control 不可达时 handler 长时间挂起
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|e| AppError::Unauthorized(format!("reqwest client build failed: {}", e)))?;

    // 透传原始客户端 IP 给 control（用于 api_keys.last_used_ip 留痕）：
    // 优先沿用上游代理追加的 X-Forwarded-For 链，无则填充本层可见的 peer 地址
    let mut verify_request = client
        .post(format!("{}/api/api-keys/verify", control_url))
        .json(&serde_json::json!({ "api_key": api_key }));
    if let Some(ip) = forwarded {
        verify_request = verify_request.header("x-forwarded-for", ip);
    }

    let resp = verify_request
        .send()
        .await
        .map_err(|e| {
            AppError::Unauthorized(format!(
                "api key verify request to control failed: {}",
                e
            ))
        })?;

    let body: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| {
            AppError::Unauthorized(format!(
                "api key verify response parse failed: {}",
                e
            ))
        })?;

    // 期望响应结构：{"success":true,"data":{"valid":true,"client_name":"<客户端名>"}}
    let valid = body["data"]["valid"].as_bool().unwrap_or(false);
    if !valid {
        return Err(AppError::Unauthorized("Invalid API key".to_string()));
    }

    let client_name = body["data"]["client_name"]
        .as_str()
        .unwrap_or("api_key")
        .to_string();

    Ok(client_name)
}

pub fn touch_api_key_if_present(req: &actix_web::HttpRequest, config: &Config) {
    let Some(api_key) = req
        .headers()
        .get("X-API-Key")
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty())
    else {
        return;
    };

    let api_key = api_key.to_string();
    let forwarded = forwarded_ip(req);
    let control_url = config.control_url.clone();

    actix_web::rt::spawn(async move {
        if let Err(e) = verify_api_key_at_control(&control_url, &api_key, forwarded).await {
            log::warn!("api key touch verify failed (ignored): {}", e);
        }
    });
}

/// Extract Bearer token from Authorization header, validate it,
/// and insert Claims into request extensions.
fn authenticate_jwt(
    req: &actix_web::HttpRequest,
    secret: &str,
) -> Result<(), AppError> {
    let auth_header = req
        .headers()
        .get("Authorization")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Missing Authorization header".to_string()))?;

    let token = auth_header
        .strip_prefix("Bearer ")
        .ok_or_else(|| AppError::Unauthorized("Invalid Authorization format".to_string()))?;

    let claims = jwt::validate_token(token, secret)
        .map_err(|e| AppError::Unauthorized(format!("Invalid token: {}", e)))?;

    req.extensions_mut().insert(claims);
    Ok(())
}
