use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

use crate::config::Config;

/// db_admin 元数据库的初始化 migration SQL 列表
///
/// 通过 include_str! 在编译期嵌入 migrations/admin/ 下的版本化脚本，
/// 确保 DB-Admin Server 启动时按版本顺序自动创建所需表结构（SSOT）。
/// migration 文件本身仍由 infra/ranxin-data/migrations/ 统一管理。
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

/// 业务库与业务账号规格表
///
/// 与 `init-databases.sh` §1/§3 的库和角色创建逻辑对应，作为运行时自愈的 SSOT。
/// 启动时由 `ensure_business_databases_and_roles` 幂等检查并补齐缺失项。
struct BusinessDbSpec {
    db_name: &'static str,
    /// 业务账号名；空字符串表示该库无独立业务账号（如 common）
    app_user: &'static str,
    /// 业务账号密码的环境变量名（与 infra/ranxin-data/.env 中的 key 一致）
    app_password_env: &'static str,
}

const BUSINESS_DB_SPECS: &[BusinessDbSpec] = &[
    BusinessDbSpec { db_name: "db_ranxin_common", app_user: "", app_password_env: "" },
    BusinessDbSpec { db_name: "db_ranxin_view", app_user: "view_app", app_password_env: "VIEW_DB_PASSWORD" },
    BusinessDbSpec { db_name: "db_ranxin_tools", app_user: "tools_app", app_password_env: "TOOLS_DB_PASSWORD" },
    BusinessDbSpec { db_name: "db_ranxin_memory", app_user: "memory_app", app_password_env: "MEMORY_DB_PASSWORD" },
    BusinessDbSpec { db_name: "db_ranxin_skill", app_user: "skill_app", app_password_env: "SKILL_DB_PASSWORD" },
    BusinessDbSpec { db_name: "db_ranxin_control", app_user: "control_app", app_password_env: "CONTROL_DB_PASSWORD" },
];

/// 业务库 migration SQL 列表
///
/// 由 DB-Admin Server 在启动时用超管账号集中执行，确保新表在业务服务
/// 启动前已存在。配合 init-databases.sh 中的首次初始化，实现幂等升级。
const BUSINESS_MIGRATIONS: &[(&str, &str)] = &[
    ("db_ranxin_skill", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/skill/V__1.0.0__skill_library.sql"))),
    ("db_ranxin_skill", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/skill/V__1.1.0__skill_tags.sql"))),
    ("db_ranxin_skill", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/skill/V__1.2.0__skill_folders.sql"))),
    ("db_ranxin_skill", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/skill/V__1.3.0__auto_publish.sql"))),
    ("db_ranxin_skill", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/skill/V__1.4.0__skill_archive.sql"))),
    ("db_ranxin_skill", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/skill/V__1.5.0__folder_descriptions.sql"))),
    ("db_ranxin_common", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/common/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_view", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/view/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_view", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/view/V__1.1.0__view_doc_versions_and_audit.sql"
    ))),
    ("db_ranxin_view", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/view/V__1.2.0__cyberpunk_photos.sql"
    ))),
    ("db_ranxin_view", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/view/V__1.3.0__cyberpunk_photo_diary.sql"
    ))),
    ("db_ranxin_view", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/view/V__1.4.0__cyberpunk_photo_variants.sql"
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
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.7.0__add_gilbert_images.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.9.0__config_hub_v2.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.10.0__prompt_item_category.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.11.0__prompt_item_pre_prompt.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.12.0__prompt_tags.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.13.0__prompt_composer.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.14.0__prompt_composer_effects.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.15.0__relax_effect_kind.sql"
    ))),
    ("db_ranxin_tools", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/tools/V__1.16.0__memo.sql"
    ))),
    ("db_ranxin_memory", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/memory/V__1.0.0__init_schema.sql"
    ))),
    ("db_ranxin_memory", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/memory/V__1.1.0__deprecate_local_api_keys.sql"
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
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.1.0__unified_auth.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.1.1__api_keys.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.2.0__api_key_last_used.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.2.1__api_key_encrypted.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.3.0__api_keys_kind.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.4.0__mcp_oauth.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.5.0__mcp_registry.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../migrations/control/V__1.6.0__mcp_governance.sql"
    ))),
    ("db_ranxin_control", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/control/V__1.7.0__file_center.sql"))),
    ("db_ranxin_control", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/control/V__1.8.0__capability_signers.sql"))),
    ("db_ranxin_control", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/control/V__1.9.0__signers.sql"))),
    ("db_ranxin_control", include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../migrations/control/V__1.10.0__signer_claims.sql"))),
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

/// 启动时幂等自愈：补齐 init-databases.sh 漏创建的业务库和业务账号
///
/// 背景：`init-databases.sh` 是 PG 镜像 entrypoint 脚本，只在 pgdata-data 卷
/// 首次初始化时执行一次。若生产卷在 init 脚本新增业务库/角色之前就已初始化
/// （例如 db_ranxin_view / view_app 是后期加入的），则这些库和角色永远不会被创建，
/// 导致业务服务连接时报 "password authentication failed"（PG 对不存在的角色
/// 统一返回此错误以防枚举），重试耗尽后 panic。
///
/// 此函数用 superuser 连接 `postgres` 维护库，按 BUSINESS_DB_SPECS 幂等检查
/// 并补齐缺失的数据库和角色，随后在各业务库中授予业务账号 DML 权限。
/// 全程幂等，已存在的库/角色/权限会被跳过，可安全重复执行。
async fn ensure_business_databases_and_roles(config: &Config) {
    let Some(admin_url) = config.business_database_url("postgres") else {
        tracing::warn!(
            "POSTGRES_PASSWORD not set, skipping business databases/roles self-heal. \
             Missing databases and roles will not be created automatically."
        );
        return;
    };

    let pool = match PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&admin_url)
        .await
    {
        Ok(p) => p,
        Err(e) => {
            tracing::warn!(
                "self-heal: failed to connect to postgres maintenance db: {}. \
                 Will retry on next startup.",
                e
            );
            return;
        }
    };

    // 阶段 1：创建缺失的业务数据库 + 业务账号（角色是实例级，在任意库中 CREATE 即可）
    for spec in BUSINESS_DB_SPECS {
        // 1a. 创建数据库（PG 不支持 CREATE DATABASE IF NOT EXISTS，先查再建）
        let db_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM pg_database WHERE datname = $1",
        )
        .bind(spec.db_name)
        .fetch_one(&pool)
        .await
        .unwrap_or(0);

        if db_exists == 0 {
            tracing::info!("self-heal: creating database {} (owner: {})", spec.db_name, config.postgres_user);
            // CREATE DATABASE 不支持参数绑定，用格式化；db_name 来自常量，无注入风险
            let sql = format!(
                "CREATE DATABASE {} OWNER \"{}\"",
                spec.db_name, config.postgres_user
            );
            if let Err(e) = sqlx::query(&sql).execute(&pool).await {
                tracing::warn!("self-heal: failed to create database {}: {}", spec.db_name, e);
                continue;
            }
        }

        // 1b. 创建业务账号（若有）
        if spec.app_user.is_empty() {
            continue;
        }
        let password = match std::env::var(spec.app_password_env) {
            Ok(p) if !p.is_empty() => p,
            _ => {
                tracing::warn!(
                    "self-heal: {} not set, skipping role creation for {}",
                    spec.app_password_env,
                    spec.app_user
                );
                continue;
            }
        };

        let role_exists: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM pg_roles WHERE rolname = $1",
        )
        .bind(spec.app_user)
        .fetch_one(&pool)
        .await
        .unwrap_or(0);

        if role_exists == 0 {
            tracing::info!("self-heal: creating role {} (login)", spec.app_user);
            // 密码转义单引号（虽然当前密码无特殊字符，保持通用性）
            let escaped_pwd = password.replace('\'', "''");
            let sql = format!(
                "CREATE ROLE \"{}\" LOGIN PASSWORD '{}'",
                spec.app_user, escaped_pwd
            );
            if let Err(e) = sqlx::query(&sql).execute(&pool).await {
                tracing::warn!("self-heal: failed to create role {}: {}", spec.app_user, e);
            }
        }
    }

    pool.close().await;

    // 阶段 2：在各业务库中授予业务账号 DML 权限（与 init-databases.sh §3 授权逻辑一致）
    for spec in BUSINESS_DB_SPECS {
        if spec.app_user.is_empty() {
            continue;
        }
        // 授权用 superuser 连接，不需要业务账号密码；
        // 但若密码未配置说明该账号不应存在，跳过授权
        if std::env::var(spec.app_password_env)
            .map(|p| p.is_empty())
            .unwrap_or(true)
        {
            continue;
        }
        let Some(db_url) = config.business_database_url(spec.db_name) else {
            continue;
        };
        let pool = match PgPoolOptions::new()
            .max_connections(1)
            .acquire_timeout(Duration::from_secs(5))
            .connect(&db_url)
            .await
        {
            Ok(p) => p,
            Err(e) => {
                tracing::warn!(
                    "self-heal: failed to connect to {} for grants: {}",
                    spec.db_name,
                    e
                );
                continue;
            }
        };

        // 授权 SQL（与 init-databases.sh §3 完全一致）
        // GRANT 是幂等的，重复执行无副作用
        let grant_sqls = [
            format!("GRANT CONNECT ON DATABASE {} TO \"{}\"", spec.db_name, spec.app_user),
            format!("GRANT USAGE ON SCHEMA public TO \"{}\"", spec.app_user),
            format!(
                "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO \"{}\"",
                spec.app_user
            ),
            format!(
                "GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO \"{}\"",
                spec.app_user
            ),
            format!(
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO \"{}\"",
                spec.app_user
            ),
            format!(
                "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO \"{}\"",
                spec.app_user
            ),
        ];

        for sql in grant_sqls {
            if let Err(e) = sqlx::query(&sql).execute(&pool).await {
                // GRANT 失败通常是角色不存在或权限已存在，warn 不中断
                tracing::warn!(
                    "self-heal: grant failed for {} on {}: {}",
                    spec.app_user,
                    spec.db_name,
                    e
                );
            }
        }

        // 同时补授 db_admin_app 只读权限（init-databases.sh §4 的循环可能漏了新创建的库）
        if let Ok(admin_user) = std::env::var("DB_ADMIN_DB_USER") {
            if !admin_user.is_empty() {
                let admin_grants = [
                    format!("GRANT CONNECT ON DATABASE {} TO \"{}\"", spec.db_name, admin_user),
                    format!("GRANT USAGE ON SCHEMA public TO \"{}\"", admin_user),
                    format!("GRANT SELECT ON ALL TABLES IN SCHEMA public TO \"{}\"", admin_user),
                    format!(
                        "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO \"{}\"",
                        admin_user
                    ),
                ];
                for sql in admin_grants {
                    let _ = sqlx::query(&sql).execute(&pool).await;
                }
            }
        }

        pool.close().await;
    }

    tracing::info!("self-heal: business databases and roles check completed");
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

    // 启动时自愈：补齐 init-databases.sh 漏创建的业务库和业务账号
    // 解决生产 pgdata-data 卷在 init 脚本更新前已初始化的历史遗留问题
    ensure_business_databases_and_roles(config).await;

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
/// 正确处理 PostgreSQL dollar-quoted string（`$$ ... $$` 和 `$tag$ ... $tag$`），
/// dollar-quoted 区域内的分号不会作为语句分隔符。
/// 仅用于初始化 migration，不处理单引号字符串字面量内的分号
/// （admin/business migration 文件无此情况）。
fn split_sql_statements(sql: &str) -> Vec<String> {
    let without_comments: String = sql
        .lines()
        .map(|line| line.trim_start())
        .filter(|line| !line.starts_with("--"))
        .collect::<Vec<_>>()
        .join("\n");

    let mut statements = Vec::new();
    let mut current = String::new();
    let mut chars = without_comments.chars().peekable();

    while let Some(ch) = chars.next() {
        current.push(ch);

        // 检测 dollar-quoted string 开始：$tag$（tag 可为空，即 $$）
        if ch == '$' {
            let mut tag = String::new();
            let mut found_open = false;
            while let Some(&next) = chars.peek() {
                if next == '$' {
                    chars.next();
                    current.push('$');
                    found_open = true;
                    break;
                } else if next.is_ascii_alphanumeric() || next == '_' {
                    tag.push(next);
                    chars.next();
                    current.push(next);
                } else {
                    break;
                }
            }

            if found_open {
                // 在 dollar-quoted 区域内，寻找匹配的结束标签 $tag$
                let close_tag = format!("${}$", tag);
                let mut window: String = String::new();
                while let Some(next) = chars.next() {
                    current.push(next);
                    window.push(next);
                    // 维持窗口长度不超过结束标签
                    if window.len() > close_tag.len() {
                        window.remove(0);
                    }
                    if window == close_tag {
                        break;
                    }
                }
            }
        } else if ch == ';' {
            let stmt = current.trim_end_matches(';').trim().to_string();
            if !stmt.is_empty() {
                statements.push(stmt);
            }
            current.clear();
        }
    }

    let stmt = current.trim().to_string();
    if !stmt.is_empty() {
        statements.push(stmt);
    }

    statements
}
