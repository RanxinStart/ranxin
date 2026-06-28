use axum::{
    extract::State,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::json;

use crate::{extractors::AuditContext, state::AppState};

use super::{model::ImportRequest, service};

/// 自动发现模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list_discovered_services))
        .route("/import", post(import_services))
}

async fn list_discovered_services(State(state): State<AppState>) -> impl IntoResponse {
    match service::discover_services(&state.config).await {
        Ok(services) => Json(json!({ "success": true, "data": services })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn import_services(
    State(state): State<AppState>,
    ctx: AuditContext,
    Json(req): Json<ImportRequest>,
) -> impl IntoResponse {
    match service::import_services(&state.pool, &state.config, req).await {
        Ok(projects) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "import_discovered_services",
                "project",
                "",
                None::<&serde_json::Value>,
                Some(&projects),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": projects })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "import_discovered_services",
                "project",
                "",
                None::<&serde_json::Value>,
                None::<&serde_json::Value>,
                &ctx,
                false,
                Some(e.to_string()),
            )
            .await;
            e.into_response()
        }
    }
}
