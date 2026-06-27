use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

/// db_admin 元数据库的初始化 migration SQL
///
/// 通过 include_str! 在编译期嵌入 migrations/admin/V__1.0.0__init_schema.sql，
/// 确保 DB-Admin Server 启动时自动创建所需表结构（SSOT）。
/// migration 文件本身仍由 ranxin-data/migrations/ 统一管理。
const ADMIN_MIGRATION_SQL: &str = include_str!("../../../migrations/admin/V__1.0.0__init_schema.sql");

/// 初始化元数据库连接池
pub async fn init_pool(database_url: &str) -> PgPool {
    PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(3))
        .connect(database_url)
        .await
        .expect("Failed to create admin database pool")
}

/// 执行 db_admin 元数据库的 migration
///
/// 在 DB-Admin Server 启动时调用，确保 admin_db_assets / admin_export_jobs / admin_audit_logs
/// 三张核心表存在。migration SQL 使用 IF NOT EXISTS 保证幂等。
pub async fn migrate_admin(pool: &PgPool) {
    tracing::info!("running admin migration...");
    // 将 SQL 按分号拆分逐条执行（psql 风格脚本无法一次性 batch 执行）
    for stmt in split_sql_statements(ADMIN_MIGRATION_SQL) {
        let trimmed = stmt.trim();
        if trimmed.is_empty() || trimmed.starts_with("--") {
            continue;
        }
        if let Err(e) = sqlx::query(trimmed).execute(pool).await {
            tracing::warn!("admin migration statement failed (may be expected): {}", e);
        }
    }
    tracing::info!("admin migration completed");
}

/// 简单的 SQL 语句拆分（按分号，忽略注释行）
///
/// 仅用于初始化 migration，不处理复杂情况（如字符串内的分号）。
/// admin migration 文件格式简单，此实现足够。
fn split_sql_statements(sql: &str) -> Vec<String> {
    sql.split(';').map(|s| s.to_string()).collect()
}
