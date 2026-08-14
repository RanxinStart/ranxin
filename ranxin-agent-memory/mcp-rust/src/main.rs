mod config;
mod context;
mod client;
mod tools;

use std::collections::HashSet;
use std::sync::Arc;

use axum::{
    extract::Request,
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
    routing::get,
    Router,
};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpService,
};

use client::BackendClient;
use config::Config;
use context::{API_KEY, CLIENT_NAME};
use tools::MemoryServer;

// ─── Middleware ───────────────────────────────────────────────────────────────

/// 从 X-API-Key / X-Client-Name 请求头注入 task_local 上下文
async fn auth_middleware(req: Request, next: Next) -> Response {
    let api_key = req
        .headers()
        .get("x-api-key")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_owned();
    let client_name = req
        .headers()
        .get("x-client-name")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_owned();

    API_KEY
        .scope(api_key, CLIENT_NAME.scope(client_name, next.run(req)))
        .await
}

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

// ─── 路由 ─────────────────────────────────────────────────────────────────────

async fn version_handler() -> axum::Json<serde_json::Value> {
    axum::Json(serde_json::json!({
        "version": env!("CARGO_PKG_VERSION"),
        "server": "ranxin-agent-memory-mcp-rust",
    }))
}

// ─── 主入口 ───────────────────────────────────────────────────────────────────

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();

    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = Config::from_env();
    let client = BackendClient::new(config.server_url.clone());

    tracing::info!("Backend server URL: {}", config.server_url);
    tracing::info!("Allowed origins: {:?}", config.allowed_origins);

    let allowed_origins: Arc<HashSet<String>> =
        Arc::new(config.allowed_origins.into_iter().collect());

    // MCP Streamable HTTP Service（每个会话创建独立 MemoryServer 实例）
    // allowed_hosts 缺失时为空 => 关闭 Host 校验（rmcp 默认只放行 localhost，公网代理必须显式放行）
    let mcp_config = rmcp::transport::streamable_http_server::StreamableHttpServerConfig::default()
        .with_allowed_hosts(config.allowed_hosts.clone());
    let mcp_service = StreamableHttpService::new(
        move || Ok(MemoryServer::new(client.clone())),
        Arc::new(LocalSessionManager::default()),
        mcp_config,
    );

    let app = Router::new()
        .route("/mcp/version", get(version_handler))
        .nest_service("/mcp", mcp_service)
        .layer(axum::middleware::from_fn(auth_middleware))
        .layer(axum::middleware::from_fn_with_state(
            allowed_origins,
            origin_middleware,
        ));

    let addr = format!("0.0.0.0:{}", config.port);
    tracing::info!("MCP Rust server listening on http://{}", addr);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
