use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

/// 初始化数据库连接池（带重试，跨 compose 项目启动顺序兼容）
///
/// ranxin-tools 与 ranxin-data 是不同的 compose 项目，无法跨项目 depends_on，
/// 启动顺序不保证。这里最多重试 60 次（每次 1 秒），等待 PG 可达。
///
/// Schema 初始化由 infra/ranxin-data/migrations/ 集中管理，
/// 由 init-databases.sh 用 superuser 在容器首次启动时执行 (SSOT)。
/// 业务服务仅持有最小特权账号（DML only），不执行任何 DDL。
pub async fn init_pool(database_url: &str) -> PgPool {
    let max_retries = 60;
    for attempt in 1..=max_retries {
        match PgPoolOptions::new()
            .max_connections(5)
            .acquire_timeout(Duration::from_secs(3))
            .connect(database_url)
            .await
        {
            Ok(pool) => {
                if attempt > 1 {
                    tracing::info!("Database connected after {} attempts", attempt);
                }
                return pool;
            }
            Err(e) => {
                tracing::warn!(
                    "Database connect attempt {}/{} failed: {}. Waiting 1s for PG to be ready...",
                    attempt,
                    max_retries,
                    e
                );
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
        }
    }
    panic!(
        "Failed to create database pool after {} attempts. Is ranxin-data (postgres-data) running on ranxin-network?",
        max_retries
    );
}
