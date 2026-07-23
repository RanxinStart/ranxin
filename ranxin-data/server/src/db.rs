use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

use crate::config::Config;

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

/// 业务库 migration SQL 列表
///
/// 由 DB-Admin Server 在启动时用超管账号集中执行，确保新表在业务服务
/// 启动前已存在。配合 init-databases.sh 中的首次初始化，实现幂等升级。
const BUSINESS_MIGRATIONS: &[(&str, &str)] = &[
    ("db_ranxin_common", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/common/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_view", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/view/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.1.0__prompt_item_version_archive.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.2.0__unify_prompt_workspace.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.3.0__add_image_content_hash.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.4.0__add_uploaded_images_registry.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.5.0__add_reference_images.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.6.0__add_players.sql"
    ))),
    ("db_ranxin_memory", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/memory/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.0.1__enum_types.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.0.2__add_build_action.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.0.3__add_updated_at_to_lifecycle_events.sql"
    ))),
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

/// 执行业务库 migrations
///
/// 用 PG 超管账号连接各业务库，在 DB-Admin Server 启动时按顺序应用 DDL。
/// 若 .env 中未配置 POSTGRES_PASSWORD，则跳过并打印警告。
pub async fn migrate_business_databases(config: &Config) {
    if config.postgres_password.is_none() {
        tracing::warn!(
            "POSTGRES_PASSWORD not set, skipping business database migrations. \
             New tables will not be created automatically."
        );
        return;
    }

    tracing::info!("running business database migrations...");
    for (db_name, sql) in BUSINESS_MIGRATIONS.iter() {
        let Some(database_url) = config.business_database_url(db_name) else {
            continue;
        };

        let pool = match PgPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(Duration::from_secs(10))
            .connect(&database_url)
            .await
        {
            Ok(p) => p,
            Err(e) => {
                tracing::warn!(
                    "failed to connect to {} for migration: {}, will retry on next startup",
                    db_name,
                    e
                );
                continue;
            }
        };

        tracing::info!("applying migrations to {}", db_name);
        for stmt in split_sql_statements(sql) {
            if stmt.is_empty() {
                continue;
            }
            if let Err(e) = sqlx::query(&stmt).execute(&pool).await {
                tracing::warn!(
                    "migration statement failed for {} (may be expected if already applied): {}",
                    db_name,
                    e
                );
            }
        }

        pool.close().await;
    }
    tracing::info!("business database migrations completed");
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
