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
    if req.headers().contains_key("X-MCP-Delegation") {
        authenticate_delegation(req, config).await
    } else if req.headers().contains_key("X-API-Key") {
        authenticate_api_key(req, config).await
    } else {
        authenticate_jwt(req, &config.jwt_secret)
    }
}

async fn authenticate_delegation(
    req: &actix_web::HttpRequest,
    config: &Config,
) -> Result<(), AppError> {
    let token = req
        .headers()
        .get("X-MCP-Delegation")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Invalid delegation".into()))?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|_| AppError::Unauthorized("Authorization unavailable".into()))?;
    let response=client.post(format!("{}/api/mcp/backend/verify",config.control_url.trim_end_matches('/'))).json(&serde_json::json!({"token":token,"backend":"view","method":req.method().as_str(),"path":req.path()})).send().await.map_err(|_|AppError::Unauthorized("Authorization unavailable".into()))?;
    if !response.status().is_success() {
        return Err(AppError::Unauthorized("Delegation rejected".into()));
    }
    let value: serde_json::Value = response
        .json()
        .await
        .map_err(|_| AppError::Unauthorized("Invalid authorization response".into()))?;
    if value["active"] != true {
        return Err(AppError::Unauthorized("Delegation rejected".into()));
    }
    req.extensions_mut().insert(Claims {
        sub: value["sub"].as_str().unwrap_or("").into(),
        user_id: value["user_id"].as_i64().unwrap_or(0) as i32,
        role: value["role"].as_str().unwrap_or("api_key").into(),
        jti: String::new(),
        exp: 0,
        iss: String::new(),
    });
    Ok(())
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

    let resp = verify_request.send().await.map_err(|e| {
        AppError::Unauthorized(format!("api key verify request to control failed: {}", e))
    })?;

    let body: serde_json::Value = resp.json().await.map_err(|e| {
        AppError::Unauthorized(format!("api key verify response parse failed: {}", e))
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
fn authenticate_jwt(req: &actix_web::HttpRequest, secret: &str) -> Result<(), AppError> {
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

#[cfg(test)]
mod delegation_tests {
    use super::*;
    use actix_web::{test, web, App, HttpResponse, HttpServer};
    use serde_json::{json, Value};
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };
    #[actix_web::test]
    async fn backend_retains_subject_and_invalid_delegation_never_falls_back() {
        let legacy_calls = Arc::new(AtomicUsize::new(0));
        let counter = legacy_calls.clone();
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server=HttpServer::new(move||{let counter=counter.clone();App::new().route("/api/mcp/backend/verify",web::post().to(|p:web::Json<Value>|async move{if p["token"]=="revoked"{HttpResponse::Unauthorized().finish()}else{assert_eq!(p["backend"],"view");assert_eq!(p["method"],"GET");assert_eq!(p["path"],"/api/docs");HttpResponse::Ok().json(json!({"active":true,"sub":p["token"],"user_id":42,"role":"viewer"}))}})).route("/api/api-keys/verify",web::post().to(move||{let counter=counter.clone();async move{counter.fetch_add(1,Ordering::SeqCst);HttpResponse::Ok().json(json!({"data":{"valid":true,"client_name":"root-fixture"}}))}}))}).workers(1).listen(listener).unwrap().run();
        let handle = server.handle();
        actix_web::rt::spawn(server);
        let cfg:Config=serde_json::from_value(json!({"host":"127.0.0.1","port":80,"database_url":"","jwt_secret":"fixture","jwt_expiry_hours":1,"docs_dir":"","admin_user":"","admin_pass":"","control_url":format!("http://{address}"),"max_doc_versions":1,"cos_secret_id":"","cos_secret_key":"","cos_bucket":"","cos_region":"","cos_custom_domain":null})).unwrap();
        let req = test::TestRequest::get()
            .uri("/api/docs")
            .insert_header(("X-MCP-Delegation", "subject-a"))
            .insert_header(("X-API-Key", "root-fixture"))
            .to_http_request();
        authenticate(&req, &cfg).await.unwrap();
        let extensions = req.extensions();
        let claims = extensions.get::<Claims>().unwrap();
        assert_eq!(claims.sub, "subject-a");
        assert_eq!(claims.user_id, 42);
        drop(extensions);
        let bad = test::TestRequest::get()
            .uri("/api/docs")
            .insert_header(("X-MCP-Delegation", "revoked"))
            .insert_header(("X-API-Key", "root-fixture"))
            .to_http_request();
        assert!(authenticate(&bad, &cfg).await.is_err());
        assert_eq!(legacy_calls.load(Ordering::SeqCst), 0);
        handle.stop(false).await;
    }
}
