//! Fail-closed inbound authorization. Backend service credentials never authenticate callers.
use axum::{
    body::{to_bytes, Body},
    extract::{Request, State},
    http::{header, StatusCode},
    middleware::Next,
    response::{IntoResponse, Response},
    Json,
};
use serde_json::{json, Value};

#[derive(Clone)]
pub struct AuthGate {
    pub control_url: String,
    pub issuer: String,
    pub resource: String,
    pub service_key: String,
    pub memory: bool,
    pub client: reqwest::Client,
}

impl AuthGate {
    pub fn new(
        control_url: String,
        issuer: String,
        resource: String,
        service_key: String,
        memory: bool,
    ) -> Self {
        Self {
            control_url,
            issuer,
            resource,
            service_key,
            memory,
            client: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(8))
                .build()
                .expect("HTTP client"),
        }
    }
    fn metadata_url(&self) -> String {
        let url =
            reqwest::Url::parse(&self.resource).expect("MCP resource must be an absolute URL");
        format!(
            "{}/.well-known/oauth-protected-resource",
            url.origin().ascii_serialization()
        )
    }
    fn denied(&self, status: StatusCode, code: &str) -> Response {
        let mut response = (status, Json(json!({"error":code}))).into_response();
        let challenge = format!(
            "Bearer resource_metadata=\"{}\", error=\"{}\"",
            self.metadata_url(),
            code
        );
        if let Ok(value) = challenge.parse() {
            response
                .headers_mut()
                .insert(header::WWW_AUTHENTICATE, value);
        }
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, "no-store".parse().unwrap());
        response
    }
}

pub fn required_scope(tool: &str, memory: bool, photo: bool) -> Option<&'static str> {
    if memory {
        return match tool {
            "search_user_memory"
            | "search_project_knowledge"
            | "load_design_philosophy"
            | "search_architecture_decision"
            | "list_memories" => Some("memory:read"),
            "remember_user_fact"
            | "store_project_knowledge"
            | "remember_design_philosophy"
            | "record_architecture_decision"
            | "remember_episodic"
            | "delete_memories"
            | "feedback_memory" => Some("memory:write"),
            _ => None,
        };
    }
    if photo {
        return match tool {
            "list_photo_diaries" => Some("photo:read"),
            "create_photo_upload"
            | "register_photo_diary"
            | "update_photo_diary"
            | "delete_photo_diary" => Some("photo:write"),
            _ => None,
        };
    }
    match tool {
        "list_documents" | "search_documents" | "read_document" | "list_document_versions" => {
            Some("blog:read")
        }
        "create_document" | "update_document" | "delete_document" | "restore_document"
        | "rollback_document" => Some("blog:write"),
        _ => None,
    }
}

pub async fn metadata(State(gate): State<AuthGate>) -> Json<Value> {
    Json(
        json!({"resource":gate.resource,"authorization_servers":[gate.issuer],
        "bearer_methods_supported":["header"],"scopes_supported":if gate.memory {vec!["memory:read","memory:write"]} else {vec!["blog:read","blog:write","photo:read","photo:write"]}}),
    )
}

pub async fn authorize(State(gate): State<AuthGate>, req: Request, next: Next) -> Response {
    if req.uri().path().starts_with("/.well-known/") || req.uri().path() == "/mcp/version" {
        return next.run(req).await;
    }
    let bearer = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|h| h.to_str().ok())
        .map(str::to_string);
    let api_key = req
        .headers()
        .get("x-api-key")
        .and_then(|h| h.to_str().ok())
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    if bearer.is_none() && api_key.is_none() {
        return gate.denied(StatusCode::UNAUTHORIZED, "invalid_token");
    }
    if gate.control_url.is_empty() {
        return gate.denied(StatusCode::SERVICE_UNAVAILABLE, "authorization_unavailable");
    }
    let photo = req.headers().get("target").and_then(|h| h.to_str().ok()) == Some("photo");
    let (parts, body) = req.into_parts();
    let bytes = match to_bytes(body, 10 * 1024 * 1024).await {
        Ok(b) => b,
        Err(_) => return gate.denied(StatusCode::PAYLOAD_TOO_LARGE, "request_too_large"),
    };
    let mut tool = String::new();
    let mut scope = None;
    if !bytes.is_empty() {
        let rpc: Value = match serde_json::from_slice(&bytes) {
            Ok(v) => v,
            Err(_) => return gate.denied(StatusCode::BAD_REQUEST, "invalid_request"),
        };
        if !rpc.is_object() {
            return gate.denied(StatusCode::BAD_REQUEST, "invalid_request");
        }
        if rpc["method"] == "tools/call" {
            tool = rpc["params"]["name"].as_str().unwrap_or("").to_string();
            scope = required_scope(&tool, gate.memory, photo);
            if scope.is_none() {
                return gate.denied(StatusCode::FORBIDDEN, "insufficient_scope");
            }
        }
    }
    let identity = if let Some(authorization) = bearer {
        let Some((scheme, token)) = authorization.split_once(' ') else {
            return gate.denied(StatusCode::UNAUTHORIZED, "invalid_token");
        };
        if !scheme.eq_ignore_ascii_case("Bearer") || token.is_empty() || gate.service_key.is_empty()
        {
            return gate.denied(StatusCode::UNAUTHORIZED, "invalid_token");
        }
        let result = gate
            .client
            .post(format!(
                "{}/oauth/introspect",
                gate.control_url.trim_end_matches('/')
            ))
            .header("x-api-key", &gate.service_key)
            .form(&[
                ("token", token),
                ("resource", &gate.resource),
                ("required_scope", scope.unwrap_or("")),
                ("tool", &tool),
            ])
            .send()
            .await;
        let response = match result {
            Ok(r) if r.status().is_success() => r,
            _ => return gate.denied(StatusCode::SERVICE_UNAVAILABLE, "authorization_unavailable"),
        };
        let value: Value = match response.json().await {
            Ok(v) => v,
            Err(_) => {
                return gate.denied(StatusCode::SERVICE_UNAVAILABLE, "authorization_unavailable")
            }
        };
        if value["active"] != true || value["aud"] != gate.resource {
            return gate.denied(StatusCode::UNAUTHORIZED, "invalid_token");
        }
        if let Some(required) = scope {
            if !value["scope"]
                .as_str()
                .unwrap_or("")
                .split_whitespace()
                .any(|s| s == required)
            {
                return gate.denied(StatusCode::FORBIDDEN, "insufficient_scope");
            }
        }
        value["sub"].as_str().unwrap_or("unknown").to_string()
    } else {
        let result = gate
            .client
            .post(format!(
                "{}/api/api-keys/verify",
                gate.control_url.trim_end_matches('/')
            ))
            .json(&json!({"api_key":api_key}))
            .send()
            .await;
        let response = match result {
            Ok(r) if r.status().is_success() => r,
            _ => return gate.denied(StatusCode::SERVICE_UNAVAILABLE, "authorization_unavailable"),
        };
        let value: Value = match response.json().await {
            Ok(v) => v,
            Err(_) => {
                return gate.denied(StatusCode::SERVICE_UNAVAILABLE, "authorization_unavailable")
            }
        };
        if value["data"]["valid"] != true {
            return gate.denied(StatusCode::UNAUTHORIZED, "invalid_token");
        }
        value["data"]["client_name"]
            .as_str()
            .unwrap_or("api-key")
            .to_string()
    };
    tracing::info!(caller=%identity,tool=%tool,resource=%gate.resource,"MCP request authorized");
    next.run(Request::from_parts(parts, Body::from(bytes)))
        .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        routing::{get, post},
        Router,
    };
    use tower::ServiceExt;
    async fn app(active: bool, scope: &'static str) -> (Router, tokio::task::JoinHandle<()>) {
        let control=Router::new().route("/oauth/introspect",post(move || async move { Json(json!({"active":active,"aud":"https://example.org/mcp/","scope":scope,"sub":"42"})) }))
            .route("/api/api-keys/verify",post(move || async move { Json(json!({"data":{"valid":active,"client_name":"test-client"}})) }));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let task = tokio::spawn(async move { axum::serve(listener, control).await.unwrap() });
        let gate = AuthGate::new(
            format!("http://{address}"),
            "https://control.example.org".into(),
            "https://example.org/mcp/".into(),
            "test-service-key".into(),
            false,
        );
        let app = Router::new()
            .route("/mcp/", post(|| async { "executed" }))
            .route(
                "/.well-known/oauth-protected-resource",
                get(metadata).with_state(gate.clone()),
            )
            .layer(axum::middleware::from_fn_with_state(gate, authorize));
        (app, task)
    }
    fn call(auth: Option<(&str, &str)>, tool: &str) -> Request {
        let mut builder = Request::builder()
            .method("POST")
            .uri("/mcp/")
            .header("content-type", "application/json");
        if let Some((name, value)) = auth {
            builder = builder.header(name, value);
        }
        builder.body(Body::from(json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":tool,"arguments":{}}}).to_string())).unwrap()
    }
    #[tokio::test]
    async fn credentials_are_required_and_read_token_cannot_write() {
        let (app, task) = app(true, "blog:read").await;
        let missing = app
            .clone()
            .oneshot(call(None, "list_documents"))
            .await
            .unwrap();
        assert_eq!(missing.status(), StatusCode::UNAUTHORIZED);
        assert!(missing.headers().contains_key(header::WWW_AUTHENTICATE));
        assert_eq!(
            app.clone()
                .oneshot(call(
                    Some(("authorization", "Bearer test")),
                    "list_documents"
                ))
                .await
                .unwrap()
                .status(),
            StatusCode::OK
        );
        assert_eq!(
            app.clone()
                .oneshot(call(
                    Some(("authorization", "Bearer test")),
                    "delete_document"
                ))
                .await
                .unwrap()
                .status(),
            StatusCode::FORBIDDEN
        );
        assert_eq!(
            app.oneshot(call(Some(("x-api-key", "test-key")), "list_documents"))
                .await
                .unwrap()
                .status(),
            StatusCode::OK
        );
        task.abort();
    }
    #[tokio::test]
    async fn invalid_or_revoked_credentials_never_execute_tools() {
        let (app, task) = app(false, "").await;
        for auth in [
            ("authorization", "Bearer revoked"),
            ("x-api-key", "revoked"),
        ] {
            assert_eq!(
                app.clone()
                    .oneshot(call(Some(auth), "list_documents"))
                    .await
                    .unwrap()
                    .status(),
                StatusCode::UNAUTHORIZED
            );
        }
        task.abort();
    }
    #[test]
    fn tools_are_bound_to_their_resource_and_target() {
        assert_eq!(
            required_scope("delete_document", false, false),
            Some("blog:write")
        );
        assert_eq!(
            required_scope("list_memories", true, false),
            Some("memory:read")
        );
        assert_eq!(required_scope("list_documents", true, false), None);
        assert_eq!(required_scope("list_documents", false, true), None);
        assert_eq!(
            required_scope("register_photo_diary", false, true),
            Some("photo:write")
        );
    }
    #[tokio::test]
    async fn actual_mcp_protocol_initializes_lists_and_calls_read_tool() {
        use rmcp::transport::streamable_http_server::{
            session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
        };
        use std::sync::Arc;
        let control=Router::new()
            .route("/oauth/introspect",post(|| async {Json(json!({"active":true,"aud":"https://example.org/mcp/","scope":"memory:read","sub":"42"}))}))
            .route("/api/memories",get(|| async {Json(json!({"list":[]}))}));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, control).await.unwrap() });
        let gate = AuthGate::new(
            base.clone(),
            "https://control.example.org".into(),
            "https://example.org/mcp/".into(),
            "test-service-key".into(),
            true,
        );
        let backend = crate::client::BackendClient::new(base, "test-service-key".into());
        let service = StreamableHttpService::new(
            move || Ok(crate::tools::MemoryServer::new(backend.clone())),
            Arc::new(LocalSessionManager::default()),
            StreamableHttpServerConfig::default()
                .with_allowed_hosts(Vec::<String>::new())
                .with_stateful_mode(false)
                .with_json_response(true),
        );
        let app = Router::new()
            .nest_service("/mcp", service)
            .layer(axum::middleware::from_fn_with_state(gate, authorize));
        for (id, method, params) in [
            (
                1,
                "initialize",
                json!({"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"integration-test","version":"1"}}),
            ),
            (2, "tools/list", json!({})),
            (
                3,
                "tools/call",
                json!({"name":"list_memories","arguments":{}}),
            ),
        ] {
            let request = Request::builder()
                .method("POST")
                .uri("/mcp")
                .header("host", "localhost")
                .header("mcp-protocol-version", "2025-03-26")
                .header("content-type", "application/json")
                .header("accept", "application/json, text/event-stream")
                .header("authorization", "Bearer test")
                .body(Body::from(
                    json!({"jsonrpc":"2.0","id":id,"method":method,"params":params}).to_string(),
                ))
                .unwrap();
            let response = app.clone().oneshot(request).await.unwrap();
            let status = response.status();
            let bytes = to_bytes(response.into_body(), 1024 * 1024).await.unwrap();
            assert_eq!(
                status,
                StatusCode::OK,
                "{method}: {}",
                String::from_utf8_lossy(&bytes)
            );
            let result: Value = serde_json::from_slice(&bytes).unwrap();
            assert!(result.get("error").is_none());
            match method {
                "initialize" => assert!(result["result"]["serverInfo"]["name"].is_string()),
                "tools/list" => assert!(result["result"]["tools"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|t| t["name"] == "list_memories")),
                _ => {
                    assert_ne!(result["result"]["isError"], true);
                    assert_eq!(result["result"]["content"][0]["type"], "text");
                    assert!(result["result"]["content"][0]["text"]
                        .as_str()
                        .unwrap()
                        .contains("暂无存储"));
                }
            }
        }
        task.abort();
    }
}
