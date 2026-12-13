use axum::{
    extract::{Query, State},
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

use crate::state::AppState;

use super::service;

/// 审计模块路由
pub fn routes() -> Router<AppState> {
    Router::new().route("/", get(list_audit_logs))
}

#[derive(Debug, Deserialize)]
pub struct AuditListQuery {
    #[serde(default = "default_limit")]
    limit: i64,
}

fn default_limit() -> i64 {
    50
}

async fn list_audit_logs(
    State(state): State<AppState>,
    Query(query): Query<AuditListQuery>,
) -> impl IntoResponse {
    match service::list_logs(&state.pool, query.limit).await {
        Ok(logs) => Json(json!({ "success": true, "data": logs })).into_response(),
        Err(e) => e.into_response(),
    }
}
