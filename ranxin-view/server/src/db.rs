use sqlx::{postgres::PgPoolOptions, PgPool, Row};
use std::time::Duration;

/// 初始化 PG 连接池
///
/// Schema 初始化由 ranxin-data/migrations/view/ 集中管理，
/// 由 init-databases.sh + DB-Admin 用 superuser 在容器首次启动时执行 (SSOT)。
/// 业务服务仅持有最小特权账号（DML only），不执行任何 DDL。
pub async fn init_pool(database_url: &str) -> PgPool {
    PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(3))
        .connect(database_url)
        .await
        .expect("Failed to create database pool")
}

/// 启动时确保 admin 账号存在（幂等）。
/// 密码使用 bcrypt 哈希存储。
pub async fn ensure_admin(pool: &PgPool, username: &str, password: &str) -> sqlx::Result<()> {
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
