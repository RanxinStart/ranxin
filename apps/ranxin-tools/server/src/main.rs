mod config;
mod db;
mod error;
mod cos;
mod modules;

use axum::{middleware, Router};
use tower_http::cors::CorsLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[derive(Clone)]
pub struct AppState {
    pub db_pool: sqlx::PgPool,
    pub config: config::Config,
    /// 上传接口限流器（upload/image 与 upload/confirm 共用）
    pub upload_limiter: modules::upload::limiter::RateLimiter,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "tools_server=debug,tower_http=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = config::Config::from_env();
    let db_pool = db::init_pool(&config.database_url).await;
    let state = AppState {
        db_pool,
        upload_limiter: modules::upload::limiter::RateLimiter::new(
            modules::upload::handler::UPLOAD_MAX_PER_WINDOW,
            modules::upload::handler::UPLOAD_WINDOW_SECS,
        ),
        config,
    };

    let app = Router::new()
        .nest("/api", modules::api_routes())
        .nest("/cfg", modules::config_hub::public_routes())
        .with_state(state.clone())
        .layer(middleware::from_fn_with_state(
            state.clone(),
            modules::auth::middleware::require_auth,
        ))
        .layer(CorsLayer::permissive());

    let listener = tokio::net::TcpListener::bind("0.0.0.0:80").await.unwrap();
    tracing::debug!("listening on {}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}
