use sqlx::PgPool;

use crate::error::AppResult;

use super::model::DashboardStats;

/// 获取仪表盘聚合统计数据
pub async fn get_stats(pool: &PgPool) -> AppResult<DashboardStats> {
    let total_projects: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects")
        .fetch_one(pool)
        .await?;

    let online_projects: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE status = 'online'")
        .fetch_one(pool)
        .await?;

    let offline_projects: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE status = 'offline'")
        .fetch_one(pool)
        .await?;

    let registered_projects: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE status = 'registered'")
        .fetch_one(pool)
        .await?;

    let deprecated_projects: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM projects WHERE status = 'deprecated'")
        .fetch_one(pool)
        .await?;

    // 最近 24 小时内生成但未应用的配置版本数量
    let pending_config_changes: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM config_versions WHERE is_active = FALSE AND created_at > NOW() - INTERVAL '24 hours'",
    )
    .fetch_one(pool)
    .await?;

    let total_config_versions: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM config_versions")
        .fetch_one(pool)
        .await?;

    let recent_audit_logs: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM audit_logs WHERE created_at > NOW() - INTERVAL '24 hours'",
    )
    .fetch_one(pool)
    .await?;

    Ok(DashboardStats {
        total_projects,
        online_projects,
        offline_projects,
        registered_projects,
        deprecated_projects,
        pending_config_changes,
        total_config_versions,
        recent_audit_logs,
    })
}
