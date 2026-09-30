mod config;
mod client;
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

// ─── target 分发 ──────────────────────────────────────────────────────────────

type DocMcpService = StreamableHttpService<DocServer, LocalSessionManager>;
type PhotoMcpService = StreamableHttpService<PhotoServer, LocalSessionManager>;

/// 同一 `/mcp` 端点下的双工具集分发：
///
/// * 请求头 `target: photo` → 照片日记工具集（PhotoServer）
/// * 未传 `target` 或传其他值 → 原本博客文档工具集（DocServer，行为不变）
///
/// 客户端接入示例（mcpServers 配置）：
/// ```json
/// { "headers": { "target": "photo" } }
/// ```
/// 即可在不新增端点/端口的前提下，让同一 URL 承载多套工具集。
#[derive(Clone)]
struct McpTargets {
    doc: DocMcpService,
    photo: PhotoMcpService,
}

async fn mcp_dispatch(
    axum::extract::State(targets): axum::extract::State<McpTargets>,
    req: Request,
) -> Response {
    let wants_photo = req
        .headers()
        .get("target")
        .and_then(|v| v.to_str().ok())
        .map(|v| v.trim().eq_ignore_ascii_case("photo"))
        .unwrap_or(false);

    if wants_photo {
        tracing::info!(target = "photo", path = %req.uri().path(), "MCP dispatch -> photo tools");
        let resp = targets.photo.oneshot(req).await.unwrap_or_else(|never| match never {});
        resp.map(axum::body::Body::new)
    } else {
        tracing::info!(target = "doc", path = %req.uri().path(), "MCP dispatch -> doc tools (default)");
        let resp = targets.doc.oneshot(req).await.unwrap_or_else(|never| match never {});
        resp.map(axum::body::Body::new)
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
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = Config::from_env();

    // BackendClient 持有 api_key（来自 MCP_API_KEY），所有请求自动附带 X-API-Key 头。
    // 不再用 task_local：rmcp StreamableHttpService 执行工具时会 spawn 新 task，
    // axum middleware 注入的 task_local 在新 task 中访问不到，导致写操作 401。
    let doc_client = BackendClient::new(config.server_url.clone(), config.api_key.clone());
    let photo_client = doc_client.clone();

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

    let doc_service: DocMcpService = StreamableHttpService::new(
        move || Ok(DocServer::new(doc_client.clone())),
        Arc::new(LocalSessionManager::default()),
        mcp_config.clone(),
    );
    let photo_service: PhotoMcpService = StreamableHttpService::new(
        move || Ok(PhotoServer::new(photo_client.clone())),
        Arc::new(LocalSessionManager::default()),
        mcp_config,
    );

    let targets = McpTargets {
        doc: doc_service,
        photo: photo_service,
    };

    let app = Router::new()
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
            touch_config,
            touch_key_middleware,
        ))
        .with_state(targets);

    let addr = format!("0.0.0.0:{}", config.port);
    tracing::info!("MCP server listening on http://{} (default: doc tools, `target: photo` header: photo tools)", addr);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
