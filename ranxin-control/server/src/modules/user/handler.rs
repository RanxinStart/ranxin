use axum::{
    extract::{Extension, Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, put},
    Json, Router,
};
use serde_json::json;

use crate::{
    error::AppError,
    modules::auth::model::AuthUser,
    state::AppState,
};

use super::model::{is_valid_role, ChangePasswordRequest, CreateUserRequest, UpdateUserRequest, UserPublic};
use super::service;

/// 用户管理模块路由（挂在 /api/users 下，受 auth_middleware 保护）
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list_users).post(create_user))
        .route("/{id}", get(get_user).put(update_user).delete(delete_user))
        .route("/{id}/password", put(change_password))
}

/// 列出所有用户（仅 super_admin）
async fn list_users(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可查看用户列表".into()));
    }
    let users = service::list_users(&state.pool).await?;
    let public: Vec<UserPublic> = users.into_iter().map(Into::into).collect();
    Ok(Json(json!({ "success": true, "data": public })))
}

/// 查询单个用户（仅 super_admin）
async fn get_user(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i32>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可查看用户".into()));
    }
    let user = service::get_user(&state.pool, id).await?;
    Ok(Json(json!({ "success": true, "data": UserPublic::from(user) })))
}

/// 创建用户（仅 super_admin）
async fn create_user(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Json(req): Json<CreateUserRequest>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可创建用户".into()));
    }
    if !is_valid_role(&req.role) {
        return Err(AppError::BadRequest(
            "role 必须是 super_admin / admin / viewer 之一".to_string(),
        ));
    }
    let user = service::create_user(&state.pool, req).await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({ "success": true, "data": UserPublic::from(user) })),
    ))
}

/// 更新用户角色/激活状态（仅 super_admin）
async fn update_user(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateUserRequest>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可更新用户".into()));
    }
    if let Some(ref role) = req.role {
        if !is_valid_role(role) {
            return Err(AppError::BadRequest(
                "role 必须是 super_admin / admin / viewer 之一".to_string(),
            ));
        }
    }
    let user = service::update_user(&state.pool, id, req).await?;
    Ok(Json(json!({ "success": true, "data": UserPublic::from(user) })))
}

/// 修改密码（super_admin 或本人）
async fn change_password(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i32>,
    Json(req): Json<ChangePasswordRequest>,
) -> Result<impl IntoResponse, AppError> {
    // 权限：super_admin 可改任意人，其他人只能改自己
    if current.role != "super_admin" && current.user_id != id {
        return Err(AppError::Forbidden("只能修改自己的密码".into()));
    }
    if req.new_password.len() < 6 {
        return Err(AppError::BadRequest("密码长度至少 6 位".to_string()));
    }
    service::change_password(&state.pool, id, &req.new_password).await?;
    Ok(Json(json!({ "success": true })))
}

/// 删除用户（仅 super_admin，不可删自己）
async fn delete_user(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(id): Path<i32>,
) -> Result<impl IntoResponse, AppError> {
    if current.role != "super_admin" {
        return Err(AppError::Forbidden("仅 super_admin 可删除用户".into()));
    }
    if current.user_id == id {
        return Err(AppError::BadRequest("不可删除当前登录用户".to_string()));
    }
    service::delete_user(&state.pool, id).await?;
    Ok(Json(json!({ "success": true })))
}
