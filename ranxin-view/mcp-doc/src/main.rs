mod auth;
mod capability;
mod client;
mod config;
mod error;
mod photo_tools;
mod tools;

use std::collections::HashSet;
use std::sync::Arc;

use axum::{
    extract::Request,
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
    routing::{any, get},
    Router,
};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpService,
};
use tower::ServiceExt;

use client::BackendClient;
use config::Config;
use photo_tools::PhotoServer;
use tools::DocServer;

// ─── Middleware ───────────────────────────────────────────────────────────────

/// Origin 白名单校验（防止 DNS rebinding）
async fn origin_middleware(
    axum::extract::State(allowed): axum::extract::State<Arc<HashSet<String>>>,
    req: Request,
    next: Next,
) -> Response {
    if let Some(origin) = req.headers().get("origin") {
        if let Ok(origin_str) = origin.to_str() {
            if !allowed.is_empty() && !allowed.contains(origin_str) {
                return (StatusCode::FORBIDDEN, "Origin not allowed").into_response();
            }
        }
    }
    next.run(req).await
}

// ─── target 分发 ──────────────────────────────────────────────────────────────

#[derive(Clone)]
struct McpTargets {
    client: BackendClient,
    config: rmcp::transport::streamable_http_server::StreamableHttpServerConfig,
}
async fn mcp_dispatch(
    axum::extract::State(targets): axum::extract::State<McpTargets>,
    req: Request,
) -> Response {
    let token = req
        .extensions()
        .get::<auth::CallerContext>()
        .and_then(|c| c.backend_token.clone());
    let client = targets.client.with_delegation(token);
    let photo = req.headers().get("target").and_then(|v| v.to_str().ok()) == Some("photo");
    if photo {
        StreamableHttpService::new(
            move || Ok(PhotoServer::new(client.clone())),
            Arc::new(LocalSessionManager::default()),
            targets.config,
        )
        .oneshot(req)
        .await
        .unwrap_or_else(|never| match never {})
        .map(axum::body::Body::new)
    } else {
        StreamableHttpService::new(
            move || Ok(DocServer::new(client.clone())),
            Arc::new(LocalSessionManager::default()),
            targets.config,
        )
        .oneshot(req)
        .await
        .unwrap_or_else(|never| match never {})
        .map(axum::body::Body::new)
    }
}

// ─── 路由 ─────────────────────────────────────────────────────────────────────

async fn version_handler() -> axum::Json<serde_json::Value> {
    axum::Json(serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "server": "ranxin-view-mcp-doc",
        "targets": {
            "default": "blog documents (DocServer)",
            "photo": "photo diaries (PhotoServer) — send header `target: photo`"
        },
    }))
}

// ─── 主入口 ───────────────────────────────────────────────────────────────────

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = Config::from_env();

    // BackendClient 持有 api_key（来自 MCP_API_KEY），所有请求自动附带 X-API-Key 头。
    // 不再用 task_local：rmcp StreamableHttpService 执行工具时会 spawn 新 task，
    // axum middleware 注入的 task_local 在新 task 中访问不到，导致写操作 401。
    let doc_client = BackendClient::new(config.server_url.clone(), config.api_key.clone());

    tracing::info!("Backend server URL: {}", config.server_url);
    tracing::info!("Allowed origins: {:?}", config.allowed_origins);
    if config.api_key.is_empty() {
        tracing::warn!("MCP_API_KEY 未配置，所有需要鉴权的接口将返回 401");
    } else {
        tracing::info!("API Key configured (len={})", config.api_key.len());
    }

    let allowed_origins: Arc<HashSet<String>> =
        Arc::new(config.allowed_origins.into_iter().collect());

    let auth_gate = auth::AuthGate::new(
        config.control_url.clone(),
        config.oauth_issuer.clone(),
        config.resource_url.clone(),
        config.api_key.clone(),
        false,
    );

    // MCP Streamable HTTP Service（无状态模式：每请求临时会话，POST 直接返回 JSON）
    // - allowed_hosts 缺失时为空 => 关闭 Host 校验（rmcp 默认只放行 localhost，公网代理必须显式放行）
    // - stateful_mode(false)：忽略客户端 Mcp-Session-Id 头，容器重建/会话过期后客户端
    //   复用旧 session id 也不会 404（TRAE 0.1.51 收到 404 不会重新 initialize，会永久失败）
    // - json_response(true)：POST 响应用 application/json 而非 SSE，规避客户端
    //   对 SSE priming 空事件（data:\nid:0/N\nretry:3000）的解析缺陷导致的空 [] 问题
    let mcp_config = rmcp::transport::streamable_http_server::StreamableHttpServerConfig::default()
        .with_allowed_hosts(config.allowed_hosts.clone())
        .with_stateful_mode(false)
        .with_json_response(true);

    let targets = McpTargets {
        client: doc_client.clone(),
        config: mcp_config,
    };

    let mcp_app: Router<()> = Router::new()
        .route(
            "/.well-known/oauth-protected-resource",
            get(auth::metadata).with_state(auth_gate.clone()),
        )
        .route(
            "/.well-known/oauth-protected-resource/mcp",
            get(auth::metadata).with_state(auth_gate.clone()),
        )
        .route("/mcp/version", get(version_handler))
        // 同一 /mcp 端点按 target header 分发到 doc / photo 工具集
        .route("/mcp", any(mcp_dispatch))
        .route("/mcp/", any(mcp_dispatch))
        .route("/mcp/{*rest}", any(mcp_dispatch))
        .layer(axum::middleware::from_fn_with_state(
            allowed_origins,
            origin_middleware,
        ))
        .layer(axum::middleware::from_fn_with_state(
            auth_gate,
            auth::authorize,
        ))
        .with_state(targets);

    // 签名能力接口：不经过 OAuth 中间件，身份由 SSH 签名者目录决定。
    let verifier = capability::Verifier::from_env().map(Arc::new);
    match &verifier {
        Some(verifier) => {
            let http = reqwest::Client::new();
            let refresher = verifier.clone();
            tokio::spawn(async move {
                loop {
                    refresher.refresh(&http).await;
                    tokio::time::sleep(std::time::Duration::from_secs(60)).await;
                }
            });
            tracing::info!(
                namespace = %std::env::var("CAPABILITY_NAMESPACE").unwrap_or_else(|_| "ranxin-view".into()),
                "capability signing enabled"
            );
        }
        None => tracing::warn!(
            "capability signing disabled: 未配置 CAPABILITY_SIGNERS_URL 或 CAPABILITY_SIGNER"
        ),
    }
    let capability_app: Router<()> = capability::routes().with_state(capability::CapabilityState {
        verifier,
        client: doc_client,
        http: reqwest::Client::new(),
    });

    let app = mcp_app.merge(capability_app);

    let addr = format!("0.0.0.0:{}", config.port);
    tracing::info!("MCP server listening on http://{} (default: doc tools, `target: photo` header: photo tools)", addr);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

#[cfg(test)]
mod identity_tests {
    use super::*;
    use axum::{extract::Query, http::HeaderMap, routing::post, Json};
    use serde_json::{json, Value};
    #[tokio::test]
    async fn simultaneous_callers_keep_their_own_backend_delegation() {
        let backend=Router::new().route("/api/mcp/authorize",post(|Json(v):Json<Value>|async move{let key=v["credential"]["value"].as_str().unwrap();Json(json!({"active":true,"allowed_tools":["list_documents"],"backend_token":format!("delegated-{key}")}))})).route("/api/docs",get(|headers:HeaderMap,Query(q):Query<std::collections::HashMap<String,String>>|async move{assert_eq!(headers["x-mcp-delegation"].to_str().unwrap(),format!("delegated-{}",q.get("category").unwrap()));Json(json!([]))}));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move { axum::serve(listener, backend).await.unwrap() });
        let gate = auth::AuthGate::new(
            base.clone(),
            "https://control.example.test".into(),
            "https://blog.example.test/mcp/".into(),
            "test-service".into(),
            false,
        );
        let config = rmcp::transport::streamable_http_server::StreamableHttpServerConfig::default()
            .with_allowed_hosts(Vec::<String>::new())
            .with_stateful_mode(false)
            .with_json_response(true);
        let app = Router::new()
            .route("/mcp/", any(mcp_dispatch))
            .layer(axum::middleware::from_fn_with_state(gate, auth::authorize))
            .with_state(McpTargets {
                client: BackendClient::new(base, "test-service".into()),
                config,
            });
        let mut calls = tokio::task::JoinSet::new();
        for i in 0..16 {
            let app = app.clone();
            calls.spawn(async move{let key=format!("client-{i}");let request=Request::builder().method("POST").uri("/mcp/").header("host","localhost").header("x-api-key",&key).header("content-type","application/json").header("accept","application/json, text/event-stream").body(axum::body::Body::from(json!({"jsonrpc":"2.0","id":i,"method":"tools/call","params":{"name":"list_documents","arguments":{"category":key}}}).to_string())).unwrap();let response=app.oneshot(request).await.unwrap();assert_eq!(response.status(),StatusCode::OK);let bytes=axum::body::to_bytes(response.into_body(),1048576).await.unwrap();let v:Value=serde_json::from_slice(&bytes).unwrap();assert_ne!(v["result"]["isError"],true,"{v}");});
        }
        while let Some(result) = calls.join_next().await {
            result.unwrap();
        }
        task.abort();
    }
}
