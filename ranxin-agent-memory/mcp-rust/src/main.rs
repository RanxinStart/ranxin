mod config;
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
use tools::MemoryServer;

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

#[derive(Clone)]
struct TouchConfig {
    control_url: String,
}

async fn touch_key_middleware(
    axum::extract::State(touch): axum::extract::State<TouchConfig>,
    req: Request,
    next: Next,
) -> Response {
    if !touch.control_url.is_empty() {
        if let Some(api_key) = req
            .headers()
            .get("X-API-Key")
            .and_then(|v| v.to_str().ok())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
        {
            let control_url = touch.control_url.clone();
            let forwarded = req
                .headers()
                .get("x-forwarded-for")
                .and_then(|v| v.to_str().ok())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            tokio::spawn(async move {
                if let Err(e) = touch_api_key(&control_url, &api_key, forwarded).await {
                    tracing::warn!("api key touch verify failed (ignored): {}", e);
                }
            });
        }
    }
    next.run(req).await
}

async fn touch_api_key(
    control_url: &str,
    api_key: &str,
    forwarded: Option<String>,
) -> anyhow::Result<()> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()?;
    let mut request = client
        .post(format!(
            "{}/api/api-keys/verify",
            control_url.trim_end_matches('/')
        ))
        .json(&serde_json::json!({ "api_key": api_key }));
    if let Some(ip) = forwarded {
        request = request.header("x-forwarded-for", ip);
    }
    let resp = request.send().await?;
    let status = resp.status();
    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        anyhow::bail!("verify rejected ({}): {}", status, body);
    }
    Ok(())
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

    // BackendClient 持有 api_key（来自 MCP_API_KEY），所有请求自动附带 X-API-Key 头。
    // 不再用 task_local：rmcp StreamableHttpService 执行工具时会 spawn 新 task，
    // axum middleware 注入的 task_local 在新 task 中访问不到，导致写操作 401。
    let client = BackendClient::new(config.server_url.clone(), config.api_key.clone());

    tracing::info!("Backend server URL: {}", config.server_url);
    tracing::info!("Allowed origins: {:?}", config.allowed_origins);
    if config.api_key.is_empty() {
        tracing::warn!("MCP_API_KEY 未配置，所有需要鉴权的接口将返回 401");
    } else {
        tracing::info!("API Key configured (len={})", config.api_key.len());
    }

    let allowed_origins: Arc<HashSet<String>> =
        Arc::new(config.allowed_origins.into_iter().collect());

    let touch_config = TouchConfig {
        control_url: config.control_url.clone(),
    };
    if touch_config.control_url.is_empty() {
        tracing::info!("CONTROL_URL 未配置，入站 X-API-Key 不做校验留痕");
    } else {
        tracing::info!("Incoming key touch enabled: {}", touch_config.control_url);
    }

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
    let mcp_service = StreamableHttpService::new(
        move || Ok(MemoryServer::new(client.clone())),
        Arc::new(LocalSessionManager::default()),
        mcp_config,
    );

    let app = Router::new()
        .route("/mcp/version", get(version_handler))
        .nest_service("/mcp", mcp_service)
        .layer(axum::middleware::from_fn_with_state(
            allowed_origins,
            origin_middleware,
        ))
        .layer(axum::middleware::from_fn_with_state(
            touch_config,
            touch_key_middleware,
        ));

    let addr = format!("0.0.0.0:{}", config.port);
    tracing::info!("MCP Rust server listening on http://{}", addr);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
