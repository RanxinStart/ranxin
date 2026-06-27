use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

/// 初始化数据库连接池
///
/// Schema 初始化由 ranxin-data/migrations/ 集中管理，
/// 由 init-databases.sh 用 superuser 在容器首次启动时执行 (SSOT)。
/// 业务服务仅持有最小特权账号（DML only），不执行任何 DDL。
pub async fn init_pool(database_url: &str) -> PgPool {
    PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(3))
        .connect(database_url)
        .await
        .expect("Failed to create database pool")
}
