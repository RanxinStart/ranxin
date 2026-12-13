use axum::{extract::State, Json};
use serde_json::{json, Value};

use crate::{error::AppError, AppState};

use super::{model::ComposerWorkspacePayload, service};

pub async fn get_workspace(
    State(state): State<AppState>,
) -> Result<Json<ComposerWorkspacePayload>, AppError> {
    Ok(Json(service::load_workspace(&state.db_pool).await?))
}

pub async fn save_workspace(
    State(state): State<AppState>,
    Json(payload): Json<ComposerWorkspacePayload>,
) -> Result<Json<Value>, AppError> {
    service::save_workspace(&state.db_pool, payload).await?;
    Ok(Json(json!({ "success": true })))
}
