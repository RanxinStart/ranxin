use crate::{config::Config, error::AppError};
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions},
    PgPool,
};
use std::time::Duration;

pub async fn init_pool(config: &Config) -> Result<PgPool, AppError> {
    let options = PgConnectOptions::new()
        .host(&config.postgres_host)
        .port(config.postgres_port)
        .username(&config.postgres_user)
        .password(&config.postgres_password)
        .database(&config.postgres_db);
    for attempt in 1..=60 {
        if let Ok(pool) = PgPoolOptions::new()
            .max_connections(10)
            .acquire_timeout(Duration::from_secs(3))
            .connect_with(options.clone())
            .await
        {
            if sqlx::query("SELECT id, vector FROM memories LIMIT 0")
                .execute(&pool)
                .await
                .is_ok()
                && sqlx::query("SELECT id FROM projects LIMIT 0")
                    .execute(&pool)
                    .await
                    .is_ok()
            {
                return Ok(pool);
            }
            pool.close().await;
        }
        tracing::warn!(attempt, "Database or memory schema is not ready");
        if attempt < 60 {
            tokio::time::sleep(Duration::from_secs((attempt / 10 + 1).min(5))).await;
        }
    }
    Err(AppError::unavailable("Memory database is not ready"))
}
