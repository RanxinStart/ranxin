mod config;
mod db;
mod error;
mod crypto;
mod modules;
mod rate_limit;

use axum::Router;
use tower_cookies::CookieManagerLayer;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::rate_limit::RateLimiter;

/// 全局应用状态
///
/// 持有元数据库连接池与运行时配置。
/// 业务库连接按需在 asset 模块中根据 admin_db_assets 动态创建。
#[derive(Clone)]
pub struct AppState {
    pub admin_pool: sqlx::PgPool,
    pub config: config::Config,
    pub rate_limiter: RateLimiter,
}

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "db_admin_server=debug,tower_http=debug".into()),
        )
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = config::Config::from_env();
    let admin_pool = db::init_pool(&config.database_url).await;
    // 启动时自动执行 db_admin migration（幂等，确保核心表存在）
    db::migrate_admin(&admin_pool).await;
    // 同时用超管账号集中执行业务库 migration，避免每次新增表都要手动进容器跑 SQL
    db::migrate_business_databases(&config).await;
    // 登录限速：15 分钟内最多 5 次失败/成功请求（防暴力破解）
    let rate_limiter = RateLimiter::new(5, 15 * 60);
    let state = AppState {
        admin_pool,
        config,
        rate_limiter,
    };

    let app = Router::new()
        .nest("/api", modules::api_routes(state.clone()))
        .with_state(state)
        .layer(CookieManagerLayer::new())
        .layer(tower_http::limit::RequestBodyLimitLayer::new(
            500 * 1024 * 1024, // 500MB，支持白皮书 2.3 节大文件分片上传
        ));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:80").await.unwrap();
    tracing::info!("DB-Admin Server listening on {}", listener.local_addr().unwrap());
    axum::serve(listener, app).await.unwrap();
}
