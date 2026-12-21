use super::{model::*, service};
use crate::{error::AppError, AppState};
use axum::{
    extract::{Path, State},
    Json,
};
use serde_json::json;
use uuid::Uuid;

pub async fn list_memos(State(state): State<AppState>) -> Result<Json<Vec<Memo>>, AppError> {
    Ok(Json(service::list_memos(&state.db_pool).await?))
}

pub async fn create_memo(
    State(state): State<AppState>,
    Json(req): Json<CreateMemoReq>,
) -> Result<Json<Memo>, AppError> {
    Ok(Json(service::create_memo(&state.db_pool, req).await?))
}

pub async fn update_memo(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(req): Json<UpdateMemoReq>,
) -> Result<Json<Memo>, AppError> {
    Ok(Json(service::update_memo(&state.db_pool, id, req).await?))
}

pub async fn delete_memo(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, AppError> {
    service::delete_memo(&state.db_pool, id).await?;
    Ok(Json(json!({"success": true})))
}
