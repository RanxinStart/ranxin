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
    pub memory: bool,
    pub client: reqwest::Client,
}

impl AuthGate {
    pub fn new(
        control_url: String,
        issuer: String,
        resource: String,
        _service_key: String,
        memory: bool,
    ) -> Self {
        Self {
            control_url,
            issuer,
            resource,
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

#[cfg(test)]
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

#[derive(Clone)]
pub struct CallerContext { pub backend_token: Option<String> }

pub async fn authorize(State(gate): State<AuthGate>, req: Request, next: Next) -> Response {
    if req.uri().path().starts_with("/.well-known/") || req.uri().path()=="/mcp/version" { return next.run(req).await; }
    let header_target=req.headers().get("target").and_then(|v|v.to_str().ok()).unwrap_or("").trim().to_ascii_lowercase();
    let alias=req.uri().path().trim_end_matches('/').strip_prefix("/mcp/").unwrap_or("");
    if !alias.is_empty() && !header_target.is_empty() && alias!=header_target { return gate.denied(StatusCode::BAD_REQUEST,"target_mismatch"); }
    let target=if alias.is_empty(){header_target.clone()}else{alias.to_owned()};
    if gate.memory && !target.is_empty() || !gate.memory && !matches!(target.as_str(),""|"doc"|"photo") {return gate.denied(StatusCode::BAD_REQUEST,"invalid_target");}
    let target=if target=="doc"{String::new()}else{target};
    let credential=if let Some(v)=req.headers().get("authorization").and_then(|v|v.to_str().ok()) {
        let Some((scheme,token))=v.split_once(' ') else{return gate.denied(StatusCode::UNAUTHORIZED,"invalid_token");};
        if !scheme.eq_ignore_ascii_case("bearer") || token.is_empty(){return gate.denied(StatusCode::UNAUTHORIZED,"invalid_token");}
        json!({"kind":if token.starts_with("mcpd_"){"delegation"}else if token.starts_with("rxo_"){"oauth"}else{"api_key"},"value":token})
    } else if let Some(v)=req.headers().get("x-api-key").and_then(|v|v.to_str().ok()) {json!({"kind":"api_key","value":v})} else{return gate.denied(StatusCode::UNAUTHORIZED,"invalid_token");};
    let (mut parts,body)=req.into_parts();let bytes=match to_bytes(body,10*1024*1024).await {Ok(b)=>b,Err(_)=>return gate.denied(StatusCode::PAYLOAD_TOO_LARGE,"request_too_large")};
    let rpc:Value=if bytes.is_empty(){json!({"method":"transport"})}else{match serde_json::from_slice(&bytes){Ok(v)=>v,Err(_)=>return gate.denied(StatusCode::BAD_REQUEST,"invalid_request")}};
    let method=rpc["method"].as_str().unwrap_or("");let tool=rpc["params"]["name"].as_str().unwrap_or("");
    if !rpc.is_object() || method.is_empty(){return gate.denied(StatusCode::BAD_REQUEST,"invalid_request");}
    if parts.headers.get("mcp-method").is_some_and(|h|h.to_str().ok()!=Some(method)) || parts.headers.get("mcp-name").is_some_and(|h|h.to_str().ok()!=Some(tool)){return gate.denied(StatusCode::BAD_REQUEST,"header_mismatch");}
    let result=gate.client.post(format!("{}/api/mcp/authorize",gate.control_url.trim_end_matches('/'))).json(&json!({"credential":credential,"resource":gate.resource,"target":target,"method":method,"tool":tool})).send().await;
    let response=match result{Ok(r)=>r,Err(_)=>return gate.denied(StatusCode::SERVICE_UNAVAILABLE,"authorization_unavailable")};
    if !response.status().is_success(){return gate.denied(if response.status().as_u16()==403{StatusCode::FORBIDDEN}else{StatusCode::UNAUTHORIZED},"invalid_token");}
    let v:Value=match response.json().await{Ok(v)=>v,Err(_)=>return gate.denied(StatusCode::SERVICE_UNAVAILABLE,"authorization_unavailable")};
    if v["active"]!=true{return gate.denied(StatusCode::UNAUTHORIZED,"invalid_token");}
    let allowed=v["allowed_tools"].as_array().cloned();
    if method=="tools/call" && allowed.as_ref().is_some_and(|a|!a.iter().any(|n|n==tool)){return gate.denied(StatusCode::FORBIDDEN,"insufficient_scope");}
    let backend_token=v["backend_token"].as_str().map(str::to_owned);
    if method=="tools/call" && backend_token.is_none(){return gate.denied(StatusCode::SERVICE_UNAVAILABLE,"delegation_unavailable");}
    parts.extensions.insert(CallerContext{backend_token});
    parts.headers.insert("target",target.parse().unwrap());
    let mut response=next.run(Request::from_parts(parts,Body::from(bytes))).await;
    response.headers_mut().insert(header::CACHE_CONTROL,"private, no-store".parse().unwrap());
    if method=="tools/list" && response.status().is_success(){if let Some(allowed)=allowed{
        let (parts,body)=response.into_parts();let bytes=match to_bytes(body,8*1024*1024).await{Ok(v)=>v,Err(_)=>return gate.denied(StatusCode::BAD_GATEWAY,"invalid_catalog")};
        let mut value:Value=match serde_json::from_slice(&bytes){Ok(v)=>v,Err(_)=>return gate.denied(StatusCode::BAD_GATEWAY,"invalid_catalog")};
        if let Some(tools)=value["result"]["tools"].as_array_mut(){tools.retain(|t|allowed.iter().any(|name|name==&t["name"]));}
        let mut parts=parts;parts.headers.remove(header::CONTENT_LENGTH);return Response::from_parts(parts,Body::from(value.to_string()));
    }}response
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
        let control=Router::new().route("/api/mcp/authorize",post(move |Json(p):Json<Value>| async move { let write=p["tool"].as_str().is_some_and(|t|required_scope(t,false,false)==Some("blog:write")); if !active{return (StatusCode::UNAUTHORIZED,Json(json!({})));} if write && !scope.contains("write"){return (StatusCode::FORBIDDEN,Json(json!({})));} (StatusCode::OK,Json(json!({"active":true,"sub":"42","allowed_tools":["list_documents"],"backend_token":"test-delegation"}))) }))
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
            .route("/api/mcp/authorize",post(|| async {Json(json!({"active":true,"sub":"42","allowed_tools":["list_documents"],"backend_token":"test-delegation"}))}))
            .route("/api/docs",get(|| async {Json(json!([]))}));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, control).await.unwrap() });
        let gate = AuthGate::new(
            base.clone(),
            "https://control.example.org".into(),
            "https://example.org/mcp/".into(),
            "test-service-key".into(),
            false,
        );
        let backend = crate::client::BackendClient::new(base, "test-service-key".into());
        let service = StreamableHttpService::new(
            move || Ok(crate::tools::DocServer::new(backend.clone())),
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
                json!({"name":"list_documents","arguments":{}}),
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
                    .any(|t| t["name"] == "list_documents")),
                _ => {
                    assert_ne!(result["result"]["isError"], true);
                    assert_eq!(result["result"]["content"][0]["type"], "text");
                    assert!(result["result"]["content"][0]["text"]
                        .as_str()
                        .unwrap()
                        .contains("未找到匹配"));
                }
            }
        }
        task.abort();
    }
}
