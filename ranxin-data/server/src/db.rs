use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

/// db_admin 元数据库的初始化 migration SQL 列表
///
/// 通过 include_str! 在编译期嵌入 migrations/admin/ 下的版本化脚本，
/// 确保 DB-Admin Server 启动时按版本顺序自动创建所需表结构（SSOT）。
/// migration 文件本身仍由 ranxin-data/migrations/ 统一管理。
const ADMIN_MIGRATION_SQLS: &[&str] = &[
    include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/admin/V__1.0.0__init_schema.sql"
    )),
    include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/admin/V__1.0.1__import_jobs.sql"
    )),
];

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
/// 在 DB-Admin Server 启动时调用，确保 admin_db_assets / admin_export_jobs /
/// admin_audit_logs / admin_import_jobs 等核心表存在。
/// migration SQL 使用 IF NOT EXISTS 保证幂等。
pub async fn migrate_admin(pool: &PgPool) {
    tracing::info!("running admin migration...");
    for (idx, sql) in ADMIN_MIGRATION_SQLS.iter().enumerate() {
        tracing::info!("applying admin migration step {}", idx + 1);
        for stmt in split_sql_statements(sql) {
            if stmt.is_empty() {
                continue;
            }
            if let Err(e) = sqlx::query(&stmt).execute(pool).await {
                tracing::warn!("admin migration statement failed (may be expected): {}", e);
            }
        }
    }
    tracing::info!("admin migration completed");
}

/// SQL 语句拆分
///
/// 先剔除 `--` 开头的注释行，再按分号拆分为多条语句。
/// 仅用于初始化 migration，不处理字符串字面量内的分号/注释
/// （admin migration 文件无此复杂情况）。
fn split_sql_statements(sql: &str) -> Vec<String> {
    let without_comments: String = sql
        .lines()
        .map(|line| line.trim_start())
        .filter(|line| !line.starts_with("--"))
        .collect::<Vec<_>>()
        .join("\n");
    without_comments
        .split(';')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}
