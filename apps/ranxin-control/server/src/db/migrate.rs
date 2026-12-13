use sqlx::PgPool;

use crate::config::Config;

/// 启动时自动执行的迁移脚本
///
/// 注意：业务子系统禁止硬编码 DDL。此处仅执行 control 库所需的
/// 最小初始化（如必要时的扩展），核心 Schema 由 infra/ranxin-data/migrations/
/// 集中管理并经 DB-Admin 发布。
pub async fn run_startup_migrations(pool: &PgPool, config: &Config) {
    // 保留扩展点：例如创建必要的函数或索引
    // 目前所有核心表均已在 infra/ranxin-data/migrations/control/ 中定义
    if let Err(e) = ensure_super_admin(pool, config).await {
        tracing::error!("Failed to ensure super_admin user: {}", e);
    }
}

/// 幂等确保 super_admin 用户存在
///
/// 当 users 表中不存在任何 super_admin 角色用户时，从 config 读取
/// admin_user/admin_password，使用 bcrypt 哈希密码后插入。
/// 已存在 super_admin 用户则跳过。
pub async fn ensure_super_admin(pool: &PgPool, config: &Config) -> Result<(), sqlx::Error> {
    let exists: Option<(i32,)> = sqlx::query_as(
        "SELECT id FROM users WHERE role = 'super_admin' LIMIT 1",
    )
    .fetch_optional(pool)
    .await?;

    if exists.is_some() {
        tracing::debug!("super_admin user already exists, skip seeding");
        return Ok(());
    }

    let password_hash = bcrypt::hash(&config.admin_password, bcrypt::DEFAULT_COST)
        .map_err(|e| sqlx::Error::Protocol(format!("bcrypt hash failed: {}", e)))?;

    sqlx::query(
        r#"
        INSERT INTO users (username, password_hash, role, is_active)
        VALUES ($1, $2, 'super_admin', true)
        ON CONFLICT (username) DO NOTHING
        "#,
    )
    .bind(&config.admin_user)
    .bind(&password_hash)
    .execute(pool)
    .await?;

    tracing::info!("Seeded super_admin user: {}", config.admin_user);
    Ok(())
}
