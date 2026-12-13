use serde::Serialize;
use serde_json::Value;
use sqlx::PgPool;

use crate::{error::AppResult, extractors::AuditContext};

use super::model::AuditLog;

/// 记录审计日志
#[allow(clippy::too_many_arguments)]
pub async fn log(
    pool: &PgPool,
    action: &str,
    target_type: &str,
    target_id: &str,
    before_state: Option<Value>,
    after_state: Option<Value>,
    operator: Option<String>,
    ip_address: Option<String>,
    success: bool,
    error_message: Option<String>,
) -> AppResult<AuditLog> {
    let log = sqlx::query_as::<_, AuditLog>(
        r#"
        INSERT INTO audit_logs (
            action, target_type, target_id, before_state, after_state,
            operator, ip_address, success, error_message
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING *
        "#,
    )
    .bind(action)
    .bind(target_type)
    .bind(target_id)
    .bind(before_state)
    .bind(after_state)
    .bind(operator)
    .bind(ip_address)
    .bind(success)
    .bind(error_message)
    .fetch_one(pool)
    .await?;

    Ok(log)
}

/// 便捷方法：将 before/after 结构序列化为 JSON 后记录审计日志
pub async fn log_operation<B, A>(
    pool: &PgPool,
    action: &str,
    target_type: &str,
    target_id: &str,
    before: Option<&B>,
    after: Option<&A>,
    ctx: &AuditContext,
    success: bool,
    error_message: Option<String>,
) -> AppResult<AuditLog>
where
    B: Serialize + ?Sized,
    A: Serialize + ?Sized,
{
    let before_state = before.map(|b| serde_json::to_value(b).unwrap_or_default());
    let after_state = after.map(|a| serde_json::to_value(a).unwrap_or_default());
    log(
        pool,
        action,
        target_type,
        target_id,
        before_state,
        after_state,
        ctx.operator.clone(),
        ctx.ip_address.clone(),
        success,
        error_message,
    )
    .await
}

/// 查询审计日志列表
pub async fn list_logs(pool: &PgPool, limit: i64) -> AppResult<Vec<AuditLog>> {
    let logs = sqlx::query_as::<_, AuditLog>(
        "SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1",
    )
    .bind(limit)
    .fetch_all(pool)
    .await?;

    Ok(logs)
}
