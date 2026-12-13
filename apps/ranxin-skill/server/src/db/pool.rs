use sqlx::postgres::{PgPool, PgPoolOptions};
use std::time::Duration;

pub async fn connect(url: &str) -> PgPool {
    for attempt in 0..6 {
        if let Ok(pool) = PgPoolOptions::new()
            .max_connections(8)
            .acquire_timeout(Duration::from_secs(4))
            .connect(url)
            .await
        {
            if sqlx::query("SELECT archived_at FROM skills LIMIT 1")
                .execute(&pool)
                .await
                .is_ok()
            {
                return pool;
            }
        }
        tokio::time::sleep(Duration::from_secs(1 << attempt.min(3))).await;
    }
    panic!("Skill database or schema unavailable")
}
