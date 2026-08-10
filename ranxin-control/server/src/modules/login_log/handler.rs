use axum::{
    extract::{Extension, Query, State},
    response::IntoResponse,
    routing::get,
    Json, Router,
};
use serde_json::json;

use crate::{
    error::AppError,
    modules::auth::model::AuthUser,
    state::AppState,
};

use super::model::{LoginLogListResponse, LoginLogQuery};
use super::service;

/// 登录日志模块路由（挂在 /api/login-logs 下，受 auth_middleware 保护）
pub fn routes() -> Router<AppState> {
    Router::new().route("/", get(list_logs))
}

/// 查询登录日志（仅 super_admin）
async fn list_logs(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Query(query): Query<LoginLogQuery>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可查看登录日志".into()));
    }
    let (items, total) = service::list_logs(&state.pool, &query).await?;
    let resp = LoginLogListResponse {
        items,
        total,
        page: query.page,
        size: query.size,
    };
    Ok(Json(json!({ "success": true, "data": resp })))
}
