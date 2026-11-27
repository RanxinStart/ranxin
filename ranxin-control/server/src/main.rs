mod clients;
mod config;
mod crypto;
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

    // 启动时执行最小化迁移扩展点（含 super_admin 播种）
    db::migrate::run_startup_migrations(&pool, &config).await;

    let reconcile_pool = pool.clone();
    let state = AppState::new(pool, config);
    if let Some(path) = &state.config.runtime_auth_file {
        let path = std::path::Path::new(&path);
        std::fs::create_dir_all(path.parent().expect("runtime key parent"))
            .expect("runtime key directory");
        let temp = path.with_extension("pending");
        std::fs::write(&temp, state.runtime_key.as_bytes()).expect("runtime grant");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::os::unix::fs::chown(&temp, Some(10001), Some(10001))
                .expect("runtime grant owner");
            std::fs::set_permissions(&temp, std::fs::Permissions::from_mode(0o400))
                .expect("runtime grant mode");
        }
        std::fs::rename(temp, path).expect("publish runtime grant");
    }

    // 每分钟清理过期的临时注册：清空公钥，保留 IP / UA / 设备留痕。
    let cleanup_pool = state.pool.clone();
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(std::time::Duration::from_secs(60));
        loop {
            ticker.tick().await;
            match crate::modules::signers::service::cleanup_expired(&cleanup_pool).await {
                Ok(0) => {}
                Ok(count) => tracing::info!(count, "expired signer requests cleaned"),
                Err(error) => tracing::warn!(%error, "signer request cleanup failed"),
            }
        }
    });

    tokio::spawn(crate::modules::lifecycle::service::status_patrol(
        state.pool.clone(),
        state.config.clone(),
        state.config_apply_lock.clone(),
    ));

    // 启动后兜底修正：control server 自身被 restart/stop 时，后台任务可能来不及回写状态
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_secs(10)).await;
        if let Err(e) =
            crate::modules::lifecycle::service::reconcile_pending_events(&reconcile_pool).await
        {
            tracing::warn!("Failed to reconcile pending lifecycle events: {}", e);
        }
    });

    let app = Router::new()
        .merge(router::app_routes(state.clone()))
        .with_state(state)
        .layer(CookieManagerLayer::new())
        .layer(tower_http::limit::RequestBodyLimitLayer::new(
            50 * 1024 * 1024,
        ));

    let listener = tokio::net::TcpListener::bind("0.0.0.0:80").await.unwrap();
    tracing::info!(
        "Ranxin Control Server listening on {}",
        listener.local_addr().unwrap()
    );
    axum::serve(listener, app).await.unwrap();
}
