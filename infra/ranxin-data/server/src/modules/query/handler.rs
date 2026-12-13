use axum::extract::{Extension, Path, State};
use axum::http::HeaderMap;
use axum::Json;

use crate::error::AppResult;
use crate::modules::auth::model::AuthUser;
use crate::modules::auth::service::client_ip;
use crate::AppState;

use super::model::*;
use super::service::QueryService;

/// 执行 SELECT 查询
pub async fn execute_query(
    State(state): State<AppState>,
    Path(asset_id): Path<i32>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Json(req): Json<QueryRequest>,
) -> AppResult<Json<QueryResponse>> {
    let result = QueryService::execute(
        &state,
        asset_id,
        req,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(result))
}
