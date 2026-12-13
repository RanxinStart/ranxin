use sqlx::{postgres::PgPoolOptions, PgPool, Row};
use std::time::Duration;

/// 初始化 PG 连接池（带重试，跨 compose 项目启动顺序兼容）
///
/// ranxin-view 与 ranxin-data 是不同的 compose 项目，无法跨项目 depends_on，
/// 启动顺序不保证。这里最多重试 60 次（每次 1 秒），等待 PG 可达。
///
/// Schema 初始化由 infra/ranxin-data/migrations/view/ 集中管理，
/// 由 init-databases.sh + DB-Admin 用 superuser 在容器首次启动时执行 (SSOT)。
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
                    log::info!("Database connected after {} attempts", attempt);
                }
                return pool;
            }
            Err(e) => {
                log::warn!(
                    "Database connect attempt {}/{} failed: {}. Waiting 1s for PG to be ready...",
                    attempt,
                    max_retries,
                    e
                );
                actix_web::rt::time::sleep(Duration::from_secs(1)).await;
            }
        }
    }
    panic!(
        "Failed to create database pool after {} attempts. Is ranxin-data (postgres-data) running on ranxin-network?",
        max_retries
    );
}

/// 启动时确保 admin 账号存在（幂等）。
/// 密码使用 bcrypt 哈希存储。
///
/// 带 60 次重试：若 users 表尚未由 DB-Admin Server 应用 migration 创建，
/// 等待 1 秒后重试，避免跨容器启动时序导致 panic。
pub async fn ensure_admin(pool: &PgPool, username: &str, password: &str) -> sqlx::Result<()> {
    for attempt in 1..=60 {
        match try_ensure_admin_once(pool, username, password).await {
            Ok(()) => return Ok(()),
            Err(e) => {
                log::warn!(
                    "ensure_admin attempt {}/60 failed: {}. Waiting 1s for migrations to be applied...",
                    attempt,
                    e
                );
                actix_web::rt::time::sleep(Duration::from_secs(1)).await;
            }
        }
    }
    // 最后一次尝试，失败则返回错误
    try_ensure_admin_once(pool, username, password).await
}

async fn try_ensure_admin_once(pool: &PgPool, username: &str, password: &str) -> sqlx::Result<()> {
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM users WHERE username = $1")
        .bind(username)
        .fetch_one(pool)
        .await?;

    if count == 0 {
        let hash = bcrypt::hash(password, 10).expect("bcrypt failed");
        sqlx::query(
            "INSERT INTO users (username, password_hash, role) VALUES ($1, $2, 'admin')",
        )
        .bind(username)
        .bind(hash)
        .execute(pool)
        .await?;
        log::info!("Admin user '{}' created", username);
    }

    Ok(())
}

/// 检测 docs 表是否为空（用于一次性数据迁移判断）
pub async fn docs_count(pool: &PgPool) -> sqlx::Result<i64> {
    sqlx::query_scalar("SELECT COUNT(*) FROM docs")
        .fetch_one(pool)
        .await
}

/// 调试用：列出所有用户（仅日志，不暴露给 API）
#[allow(dead_code)]
pub async fn _list_users_debug(pool: &PgPool) -> sqlx::Result<Vec<String>> {
    let rows = sqlx::query("SELECT username FROM users ORDER BY id").fetch_all(pool).await?;
    Ok(rows.iter().map(|r| r.get::<String, _>(0)).collect())
}

#[cfg(test)]
mod tests {
    // 注意：DB 集成测试需要真实 PG 连接，留待 CI/CD 或本地手动执行。
    // 业务逻辑测试见 services/scanner.rs 的纯函数测试。
}
