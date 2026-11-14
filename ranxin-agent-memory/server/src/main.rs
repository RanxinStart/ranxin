use ranxin_memory_server::{
    config::Config, db, embedder::LocalEmbedder, llm::MinimaxClient,
    modules::auth::service::AuthService, router, state::AppState,
};
use std::{net::SocketAddr, sync::Arc};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    let _ = dotenvy::from_filename("../.env");
    let config = Arc::new(Config::from_env()?);
    let pool = db::init_pool(&config).await?;
    let embedder = Arc::new(LocalEmbedder::load(&config).await?);
    let state = AppState {
        pool: pool.clone(),
        embedder,
        facts: Arc::new(MinimaxClient::new(&config)?),
        auth: Arc::new(AuthService::new(&config)?),
        config: config.clone(),
    };
    let listener = tokio::net::TcpListener::bind(("0.0.0.0", config.port)).await?;
    tracing::info!(port = config.port, "Memory server ready");
    axum::serve(
        listener,
        router::app(state).into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown())
    .await?;
    pool.close().await;
    Ok(())
}

async fn shutdown() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };
    #[cfg(unix)]
    let terminate = async {
        if let Ok(mut signal) =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())
        {
            signal.recv().await;
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();
    tokio::select! {_ = ctrl_c=>{},_ = terminate=>{}}
}
