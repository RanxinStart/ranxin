use axum::{
    extract::State,
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use serde_json::json;

use crate::state::AppState;

use super::service;

/// 仪表盘模块路由
pub fn routes() -> Router<AppState> {
    Router::new().route("/", get(get_dashboard))
}

async fn get_dashboard(State(state): State<AppState>) -> impl IntoResponse {
    match service::get_stats(&state.pool).await {
        Ok(stats) => Json(json!({ "success": true, "data": stats })).into_response(),
        Err(e) => e.into_response(),
    }
}
