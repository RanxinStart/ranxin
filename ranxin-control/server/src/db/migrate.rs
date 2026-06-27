use sqlx::PgPool;

/// 启动时自动执行的迁移脚本
///
/// 注意：业务子系统禁止硬编码 DDL。此处仅执行 control 库所需的
/// 最小初始化（如必要时的扩展），核心 Schema 由 ranxin-data/migrations/
/// 集中管理并经 DB-Admin 发布。
pub async fn run_startup_migrations(pool: &PgPool) {
    // 保留扩展点：例如创建必要的函数或索引
    // 目前所有核心表均已在 ranxin-data/migrations/control/ 中定义
    let _ = pool;
}
