use axum::{extract::{Path, State}, Json};
use uuid::Uuid;
use crate::{AppState, error::AppError};
use super::{model::*, service};
use serde_json::json;

pub async fn list_players(State(state): State<AppState>) -> Result<Json<Vec<Player>>, AppError> {
    let items = service::list_players(&state.db_pool).await?;
    Ok(Json(items))
}

pub async fn create_player(State(state): State<AppState>, Json(req): Json<CreatePlayerReq>) -> Result<Json<Player>, AppError> {
    let item = service::create_player(&state.db_pool, req).await?;
    Ok(Json(item))
}

pub async fn update_player(State(state): State<AppState>, Path(id): Path<Uuid>, Json(req): Json<UpdatePlayerReq>) -> Result<Json<Player>, AppError> {
    let item = service::update_player(&state.db_pool, id, req).await?;
    Ok(Json(item))
}

pub async fn delete_player(State(state): State<AppState>, Path(id): Path<Uuid>) -> Result<Json<serde_json::Value>, AppError> {
    service::delete_player(&state.db_pool, id).await?;
    Ok(Json(json!({"success": true})))
}
