use crate::config::Config;
use sqlx::PgPool;

/// 全局应用状态
///
/// 持有数据库连接池与运行时配置，通过 Axum State 注入到 handler。
#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub config: Config,
}

impl AppState {
    pub fn new(pool: PgPool, config: Config) -> Self {
        Self { pool, config }
    }
}
