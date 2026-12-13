mod agent;
mod auth;
mod client;
mod config;
mod tools;

use std::collections::HashSet;
use std::sync::Arc;

use axum::{
    extract::Request,
    http::StatusCode,
    middleware::Next,
    response::{IntoResponse, Response},
};

use config::Config;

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
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();

    let config = Config::from_env();

    let app = agent::router(&config.control_url, &config.server_url)?;

    let addr = format!("0.0.0.0:{}", config.port);
    tracing::info!("Memory HTTP Agent listening on http://{}", addr);

    let listener = tokio::net::TcpListener::bind(&addr).await?;
    axum::serve(listener, app).await?;

    Ok(())
}
