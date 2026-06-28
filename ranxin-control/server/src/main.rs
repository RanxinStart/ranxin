mod clients;
mod config;
mod db;
mod error;
mod extractors;
mod modules;
mod router;
mod state;
mod templates;

use axum::Router;
use state::AppState;
use tower_cookies::CookieManagerLayer;
use tower_http::cors::CorsLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "ranxin_control_server=debug,tower_http=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = config::Config::from_env();
    let pool = db::pool::init_pool(&config.database_url).await;

    // 启动时执行最小化迁移扩展点
    db::migrate::run_startup_migrations(&pool).await;

    let state = AppState::new(pool, config);

    let app = Router::new()
        .merge(router::app_routes(state.clone()))
        .with_state(state)
        .layer(CorsLayer::permissive())
        .layer(CookieManagerLayer::new())
        .layer(tower_http::limit::RequestBodyLimitLayer::new(50 * 1024 * 1024));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:80").await.unwrap();
    tracing::info!("Ranxin Control Server listening on {}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}
