use axum::{
    extract::{Extension, Path, Query, State},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;

use crate::{
    error::AppError,
    extractors::AuditContext,
    modules::auth::model::AuthUser,
    state::AppState,
};

use super::service;

/// 配置模块路由
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/preview", get(preview_config))
        .route("/generate", post(generate_config))
        .route("/apply", post(apply_config))
        .route("/versions", get(list_versions))
        .route("/versions/{id}", get(get_version))
        .route("/rollback/{id}", post(rollback_config))
}

async fn preview_config(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
) -> impl IntoResponse {
    if current.role != "super_admin" {
        return AppError::Forbidden("仅 super_admin 可预览 Gateway 配置".into()).into_response();
    }
    match service::preview_config(&state.pool, &state.config).await {
        Ok(preview) => Json(json!({ "success": true, "data": preview })).into_response(),
        Err(e) => e.into_response(),
    }
}

#[derive(Debug, Deserialize)]
pub struct GenerateRequest {
    applied_by: Option<String>,
}

async fn generate_config(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Json(req): Json<GenerateRequest>,
) -> impl IntoResponse {
    if current.role != "super_admin" {
        return AppError::Forbidden("仅 super_admin 可生成 Gateway 配置".into()).into_response();
    }
    let operator = ctx.operator.clone().or(req.applied_by);
    match service::save_config_version(&state.pool, &state.config, operator).await {
        Ok(version) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "generate_config",
                "config_version",
                &version.id.to_string(),
                None::<&serde_json::Value>,
                Some(&version),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": version })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "generate_config",
                "config_version",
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

#[derive(Debug, Deserialize)]
pub struct ApplyRequest {
    applied_by: Option<String>,
}

async fn apply_config(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Json(req): Json<ApplyRequest>,
) -> impl IntoResponse {
    if current.role != "super_admin" {
        return AppError::Forbidden("仅 super_admin 可应用 Gateway 配置".into()).into_response();
    }
    let operator = ctx.operator.clone().or(req.applied_by);
    match service::apply_config(&state.pool, &state.config, &state.config_apply_lock, operator).await {
        Ok(version) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "apply_config",
                "config_version",
                &version.id.to_string(),
                None::<&serde_json::Value>,
                Some(&version),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": version })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "apply_config",
                "config_version",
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

#[derive(Debug, Deserialize)]
pub struct VersionListQuery {
    #[serde(default = "default_limit")]
    limit: i64,
}

fn default_limit() -> i64 {
    50
}

async fn list_versions(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Query(query): Query<VersionListQuery>,
) -> impl IntoResponse {
    if current.role != "super_admin" {
        return AppError::Forbidden("仅 super_admin 可查看配置版本".into()).into_response();
    }
    match service::list_versions(&state.pool, query.limit).await {
        Ok(versions) => Json(json!({ "success": true, "data": versions })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn get_version(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if current.role != "super_admin" {
        return AppError::Forbidden("仅 super_admin 可查看配置版本".into()).into_response();
    }
    match service::get_version(&state.pool, id).await {
        Ok(version) => Json(json!({ "success": true, "data": version })).into_response(),
        Err(e) => e.into_response(),
    }
}

async fn rollback_config(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Path(id): Path<i32>,
) -> impl IntoResponse {
    if current.role != "super_admin" {
        return AppError::Forbidden("仅 super_admin 可回滚 Gateway 配置".into()).into_response();
    }
    let operator = ctx.operator.clone();
    match service::rollback_config(&state.pool, &state.config, &state.config_apply_lock, id, operator).await {
        Ok(version) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "rollback_config",
                "config_version",
                &id.to_string(),
                None::<&serde_json::Value>,
                Some(&version),
                &ctx,
                true,
                None,
            )
            .await;
            Json(json!({ "success": true, "data": version })).into_response()
        }
        Err(e) => {
            let _ = crate::modules::audit::service::log_operation(
                &state.pool,
                "rollback_config",
                "config_version",
                &id.to_string(),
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
