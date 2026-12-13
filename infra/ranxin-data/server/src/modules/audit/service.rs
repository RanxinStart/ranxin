use crate::error::AppResult;
use crate::AppState;

use super::model::*;

/// 审计 Service
///
/// 落实白皮书 2.4 节「全局行为水痕」：
///   所有数据访问操作精确记录到 admin_audit_logs
pub struct AuditService;

impl AuditService {
    /// 记录审计日志
    pub async fn log(
        pool: &sqlx::PgPool,
        operator: &str,
        ip: &str,
        target_project: &str,
        target_db: &str,
        action: &str,
        sql: &str,
        affected_rows: i64,
        risk_level: &str,
    ) -> AppResult<()> {
        sqlx::query(
            r#"INSERT INTO admin_audit_logs
               (operator, ip_address, target_project, target_db, action, executed_sql, affected_rows, risk_level)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)"#,
        )
        .bind(operator)
        .bind(ip)
        .bind(target_project)
        .bind(target_db)
        .bind(action)
        .bind(sql)
        .bind(affected_rows)
        .bind(risk_level)
        .execute(pool)
        .await?;
        Ok(())
    }

    /// 查询审计日志
    pub async fn list(
        state: &AppState,
        query: AuditQuery,
        operator: &str,
        ip: &str,
    ) -> AppResult<Vec<AuditLogResponse>> {
        let limit = query.limit.unwrap_or(100).clamp(1, 500);
        let rows = sqlx::query_as::<_, AuditLogResponse>(
            r#"SELECT id, operator, ip_address, target_project, target_db,
                      action, executed_sql, affected_rows, risk_level, created_at
               FROM admin_audit_logs
               WHERE ($1::text IS NULL OR operator = $1)
                 AND ($2::text IS NULL OR target_project = $2)
                 AND ($3::text IS NULL OR target_db = $3)
                 AND ($4::text IS NULL OR risk_level = $4)
               ORDER BY created_at DESC
               LIMIT $5"#,
        )
        .bind(query.operator.as_deref())
        .bind(query.target_project.as_deref())
        .bind(query.target_db.as_deref())
        .bind(query.risk_level.as_deref())
        .bind(limit)
        .fetch_all(&state.admin_pool)
        .await?;

        let _ = Self::log(
            &state.admin_pool,
            operator,
            ip,
            "db_admin",
            "db_admin",
            "audit_query",
            "query audit logs",
            rows.len() as i64,
            "normal",
        ).await;

        Ok(rows)
    }
}
