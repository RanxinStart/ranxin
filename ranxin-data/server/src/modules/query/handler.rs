use axum::extract::{Path, State};
use axum::Json;

use crate::error::AppResult;
use crate::AppState;

use super::model::*;
use super::service::QueryService;

/// 执行 SELECT 查询
pub async fn execute_query(
    State(state): State<AppState>,
    Path(asset_id): Path<i32>,
    Json(req): Json<QueryRequest>,
) -> AppResult<Json<QueryResponse>> {
    let result = QueryService::execute(&state, asset_id, req).await?;
    Ok(Json(result))
}
