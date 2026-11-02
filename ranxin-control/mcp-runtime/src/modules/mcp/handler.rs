use crate::{clients::mcp as peer, state::Runtime};
use axum::{
    body::to_bytes,
    extract::{Path, Request, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::{Duration, Instant};
fn credential(h: &HeaderMap) -> Option<Value> {
    if let Some(v) = h.get("x-api-key").and_then(|v| v.to_str().ok()) {
        return Some(json!({"kind":"api_key","value":v}));
    }
    let v = h.get(header::AUTHORIZATION)?.to_str().ok()?;
    let (scheme, token) = v.split_once(' ')?;
    if !scheme.eq_ignore_ascii_case("bearer") {
        return None;
    }
    Some(json!({"kind":if token.starts_with("rxo_"){"oauth"}else{"api_key"},"value":token}))
}
fn failure(
    s: &Runtime,
    profile: &str,
    status: StatusCode,
    id: Value,
    code: i32,
    message: &str,
) -> Response {
    let mut r = (
        status,
        Json(json!({"jsonrpc":"2.0","id":id,"error":{"code":code,"message":message}})),
    )
        .into_response();
    r.headers_mut()
        .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
    if status == StatusCode::UNAUTHORIZED {
        let challenge = format!(
            "Bearer resource_metadata=\"{}/.well-known/oauth-protected-resource/mcp/profiles/{}\"",
            s.issuer, profile
        );
        if let Ok(v) = challenge.parse() {
            r.headers_mut().insert(header::WWW_AUTHENTICATE, v);
        }
    }
    r
}
pub(crate) async fn metadata(State(s): State<Runtime>, Path(profile): Path<String>) -> Json<Value> {
    Json(
        json!({"resource":format!("{}/mcp/profiles/{}",s.issuer,profile),"authorization_servers":[s.issuer],"bearer_methods_supported":["header"]}),
    )
}
pub(crate) async fn dispatch(
    State(s): State<Runtime>,
    Path(profile): Path<String>,
    req: Request,
) -> Response {
    let expected = reqwest::Url::parse(&s.issuer).ok().map(|u| match u.port() {
        Some(port) => format!("{}:{}", u.host_str().unwrap_or(""), port),
        None => u.host_str().unwrap_or("").to_owned(),
    });
    let actual = req
        .headers()
        .get(header::HOST)
        .and_then(|v| v.to_str().ok());
    if actual != expected.as_deref() {
        return StatusCode::FORBIDDEN.into_response();
    }
    let origin = req
        .headers()
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok());
    if origin.is_some_and(|v| v != s.issuer) {
        return StatusCode::FORBIDDEN.into_response();
    }
    let Some(c) = credential(req.headers()) else {
        return failure(
            &s,
            &profile,
            StatusCode::UNAUTHORIZED,
            Value::Null,
            -32001,
            "Authentication required",
        );
    };
    let verb = req.method().clone();
    let headers = req.headers().clone();
    let bytes = match to_bytes(req.into_body(), 1024 * 1024).await {
        Ok(v) => v,
        Err(_) => return StatusCode::PAYLOAD_TOO_LARGE.into_response(),
    };
    let rpc: Value = if bytes.is_empty() {
        json!({"method":"transport"})
    } else {
        match serde_json::from_slice(&bytes) {
            Ok(v) => v,
            Err(_) => {
                return failure(
                    &s,
                    &profile,
                    StatusCode::BAD_REQUEST,
                    Value::Null,
                    -32700,
                    "Invalid JSON",
                )
            }
        }
    };
    let id = rpc.get("id").cloned().unwrap_or(Value::Null);
    let method = rpc["method"].as_str().unwrap_or("");
    if !rpc.is_object() || method.is_empty() {
        return failure(
            &s,
            &profile,
            StatusCode::BAD_REQUEST,
            id,
            -32600,
            "Invalid request",
        );
    }
    if let Some(m) = headers.get("mcp-method") {
        if m.to_str().ok() != Some(method) {
            return failure(
                &s,
                &profile,
                StatusCode::BAD_REQUEST,
                id,
                -32020,
                "Header mismatch",
            );
        }
    }
    let tool = rpc["params"]["name"].as_str().unwrap_or("");
    if let Some(n) = headers.get("mcp-name") {
        if n.to_str().ok() != Some(tool) {
            return failure(
                &s,
                &profile,
                StatusCode::BAD_REQUEST,
                id,
                -32020,
                "Header mismatch",
            );
        }
    }
    let auth_method = if method == "notifications/cancelled" {
        "ping"
    } else {
        method
    };
    let plan=match s.control("/internal/mcp/plan",json!({"profile":profile,"credential":c,"method":auth_method,"tool":tool,"query":rpc["params"]["query"].as_str().unwrap_or("")})).await{Ok(v)=>v["data"].clone(),Err(status)=>return failure(&s,&profile,status,id,-32001,"Resource or tool unavailable")};
    if verb != axum::http::Method::POST {
        return if verb == axum::http::Method::DELETE {
            StatusCode::OK.into_response()
        } else {
            StatusCode::METHOD_NOT_ALLOWED.into_response()
        };
    }
    if method == "server/discover" {
        return failure(
            &s,
            &profile,
            StatusCode::BAD_REQUEST,
            id,
            -32022,
            "Supported protocol versions: 2025-03-26, 2025-06-18, 2025-11-25",
        );
    }
    let version = headers
        .get("mcp-protocol-version")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("2025-03-26");
    if !matches!(version, "2025-03-26" | "2025-06-18" | "2025-11-25") {
        return failure(
            &s,
            &profile,
            StatusCode::BAD_REQUEST,
            id,
            -32022,
            "Unsupported protocol version",
        );
    }
    let result = match method {
        "initialize" => {
            let version = rpc["params"]["protocolVersion"]
                .as_str()
                .filter(|v| matches!(*v, "2025-03-26" | "2025-06-18" | "2025-11-25"))
                .unwrap_or("2025-03-26");
            json!({"protocolVersion":version,"capabilities":{"tools":{}},"serverInfo":{"name":"ranxin-mcp-runtime","version":"0.1.0"},"instructions":"Tools reflect your current grants and profile membership. tools/search accepts a query."})
        }
        "notifications/initialized" => return StatusCode::ACCEPTED.into_response(),
        "notifications/cancelled" => {
            let key = format!(
                "{}:{}:{}:{}",
                plan["subject"], plan["client_id"], profile, rpc["params"]["requestId"]
            );
            if let Some(handle) = s.active.lock().await.remove(&key) {
                let _ = handle.send(());
            }
            return StatusCode::ACCEPTED.into_response();
        }
        "ping" => json!({}),
        "tools/list" | "tools/search" => {
            let tools = plan["tools"].as_array().cloned().unwrap_or_default();
            let hash = hex::encode(Sha256::digest(
                serde_json::to_vec(&tools).unwrap_or_default(),
            ));
            let cursor = rpc["params"]["cursor"].as_str().unwrap_or("");
            let offset = if cursor.is_empty() {
                0
            } else {
                let Some((revision, offset)) = cursor.split_once(':') else {
                    return failure(
                        &s,
                        &profile,
                        StatusCode::BAD_REQUEST,
                        id,
                        -32602,
                        "Invalid cursor",
                    );
                };
                if revision != hash {
                    return failure(
                        &s,
                        &profile,
                        StatusCode::BAD_REQUEST,
                        id,
                        -32602,
                        "Catalog changed; restart pagination",
                    );
                }
                match offset.parse::<usize>() {
                    Ok(n) if n <= tools.len() => n,
                    _ => {
                        return failure(
                            &s,
                            &profile,
                            StatusCode::BAD_REQUEST,
                            id,
                            -32602,
                            "Invalid cursor",
                        )
                    }
                }
            };
            let mut v = json!({"tools":tools.iter().skip(offset).take(100).collect::<Vec<_>>()});
            if offset + 100 < tools.len() {
                v["nextCursor"] = json!(format!("{}:{}", hash, offset + 100));
            }
            v
        }
        "tools/call" => {
            let start = Instant::now();
            let args = rpc["params"].get("arguments").cloned().unwrap_or(json!({}));
            let validator = match jsonschema::validator_for(&plan["schema"]) {
                Ok(v) => v,
                Err(_) => {
                    s.finish(&plan, "failed", start, Some("invalid_schema"))
                        .await;
                    return failure(
                        &s,
                        &profile,
                        StatusCode::BAD_GATEWAY,
                        id,
                        -32603,
                        "Invalid registered schema",
                    );
                }
            };
            if !validator.is_valid(&args) {
                s.finish(&plan, "failed", start, Some("invalid_arguments"))
                    .await;
                return failure(
                    &s,
                    &profile,
                    StatusCode::BAD_REQUEST,
                    id,
                    -32602,
                    "Arguments do not match tool schema",
                );
            }
            let remote: super::model::Remote = match serde_json::from_value(plan["remote"].clone()) {
                Ok(v) => v,
                Err(_) => {
                    s.finish(&plan, "failed", start, Some("invalid_route"))
                        .await;
                    return failure(
                        &s,
                        &profile,
                        StatusCode::BAD_GATEWAY,
                        id,
                        -32603,
                        "Invalid route",
                    );
                }
            };
            let mut peer = peer::Peer::new(s.client.clone(), remote);
            let name = plan["tool"].as_str().unwrap_or("").to_owned();
            let mut params = rpc["params"].clone();
            params["name"] = json!(name);
            let (cancel_tx, cancel_rx) = tokio::sync::oneshot::channel();
            let call = tokio::spawn(async move {
                let result = tokio::select! {_=cancel_rx=>Err("cancelled".to_owned()),r=tokio::time::timeout(Duration::from_secs(45),async{peer.open().await?;peer.rpc("tools/call",params).await})=>r.map_err(|_|"call_timeout".to_owned()).and_then(|v|v)};
                peer.close().await;
                result
            });
            let key = format!(
                "{}:{}:{}:{}",
                plan["subject"], plan["client_id"], profile, id
            );
            s.active.lock().await.insert(key.clone(), cancel_tx);
            let result = call.await;
            s.active.lock().await.remove(&key);
            match result {
                Ok(Ok(result)) => {
                    let failed = result["isError"] == true;
                    s.finish(
                        &plan,
                        if failed { "failed" } else { "succeeded" },
                        start,
                        if failed { Some("tool_error") } else { None },
                    )
                    .await;
                    result
                }
                Ok(Err(ref code)) if code == "cancelled" => {
                    s.finish(&plan, "cancelled", start, Some("cancelled")).await;
                    return failure(
                        &s,
                        &profile,
                        StatusCode::OK,
                        id,
                        -32800,
                        "Request cancelled",
                    );
                }
                Ok(Err(_)) => {
                    s.finish(&plan, "failed", start, Some("downstream_failed"))
                        .await;
                    return failure(
                        &s,
                        &profile,
                        StatusCode::BAD_GATEWAY,
                        id,
                        -32603,
                        "Downstream call failed",
                    );
                }
                Err(_) => {
                    s.finish(&plan, "cancelled", start, Some("cancelled")).await;
                    return failure(
                        &s,
                        &profile,
                        StatusCode::OK,
                        id,
                        -32800,
                        "Request cancelled",
                    );
                }
            }
        }
        _ => {
            return failure(
                &s,
                &profile,
                StatusCode::OK,
                id,
                -32601,
                "Method not supported",
            )
        }
    };
    (
        [("cache-control", "private, no-store")],
        Json(json!({"jsonrpc":"2.0","id":id,"result":result})),
    )
        .into_response()
}
