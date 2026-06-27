use axum::extract::{Query, State};
use axum::Json;

use crate::error::AppResult;
use crate::AppState;

use super::model::*;
use super::service::AuditService;

/// 查询审计日志
pub async fn list_audits(
    State(state): State<AppState>,
    Query(query): Query<AuditQuery>,
) -> AppResult<Json<Vec<AuditLogResponse>>> {
    let logs = AuditService::list(&state, query).await?;
    Ok(Json(logs))
}
