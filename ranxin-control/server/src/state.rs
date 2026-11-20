use std::sync::Arc;

use crate::{config::Config, modules::auth::rate_limiter::LoginRateLimiter};
use sqlx::PgPool;

/// 全局应用状态
///
/// 持有数据库连接池、运行时配置与登录限流器，通过 Axum State 注入到 handler。
#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub file_io: Arc<tokio::sync::Semaphore>,
    pub config: Config,
    pub rate_limiter: LoginRateLimiter,
    pub config_apply_lock: Arc<tokio::sync::Mutex<()>>,
    pub runtime_key: Arc<String>,
}

impl AppState {
    pub fn new(pool: PgPool, config: Config) -> Self {
        Self {
            pool,
            file_io: Arc::new(tokio::sync::Semaphore::new(4)),
            config,
            rate_limiter: LoginRateLimiter::new(),
            config_apply_lock: Arc::new(tokio::sync::Mutex::new(())),
            runtime_key: Arc::new(crate::modules::oauth::service::secret()),
        }
    }
}
