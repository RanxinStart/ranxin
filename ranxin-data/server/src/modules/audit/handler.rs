use axum::extract::{Extension, Query, State};
use axum::http::HeaderMap;
use axum::Json;

use crate::error::AppResult;
use crate::modules::auth::model::AuthUser;
use crate::modules::auth::service::client_ip;
use crate::AppState;

use super::model::*;
use super::service::AuditService;

/// 查询审计日志
pub async fn list_audits(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Query(query): Query<AuditQuery>,
) -> AppResult<Json<Vec<AuditLogResponse>>> {
    let logs = AuditService::list(
        &state,
        query,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(logs))
}
