use axum::{
    extract::{Extension, Path, State},
    http::header,
    response::IntoResponse,
    Json,
};
use serde_json::json;

use crate::{
    error::AppError, extractors::AuditContext, modules::auth::model::AuthUser, state::AppState,
};

use super::model::{CreateRequest, IssueRequest, TouchRequest, UpdateRequest};
use super::service;

pub async fn allowed(State(state): State<AppState>) -> Result<impl IntoResponse, AppError> {
    let data = service::allowed(&state.pool).await?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "success": true, "data": data })),
    ))
}

pub async fn touch(
    State(state): State<AppState>,
    Json(req): Json<TouchRequest>,
) -> Result<impl IntoResponse, AppError> {
    service::touch(&state.pool, &req.principal).await?;
    Ok(Json(json!({ "success": true })))
}

pub async fn list(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
) -> Result<impl IntoResponse, AppError> {
    require_super_admin(&current)?;
    let data = service::list(&state.pool).await?;
    Ok(Json(json!({ "success": true, "data": data })))
}

pub async fn create(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Json(req): Json<CreateRequest>,
) -> Result<impl IntoResponse, AppError> {
    require_super_admin(&current)?;
    let data = service::create(&state.pool, req, &ctx).await?;
    Ok(Json(json!({ "success": true, "data": data })))
}

/// 由 Control 生成密钥对。私钥只出现在本次响应里，不入库、不写日志。
pub async fn issue(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Json(req): Json<IssueRequest>,
) -> Result<impl IntoResponse, AppError> {
    require_super_admin(&current)?;
    let data = service::issue(&state.pool, req, &ctx).await?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "success": true, "data": data })),
    ))
}

pub async fn update(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Path(id): Path<i32>,
    Json(req): Json<UpdateRequest>,
) -> Result<impl IntoResponse, AppError> {
    require_super_admin(&current)?;
    let data = service::update(&state.pool, id, req, &ctx).await?;
    Ok(Json(json!({ "success": true, "data": data })))
}

pub async fn delete(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Path(id): Path<i32>,
) -> Result<impl IntoResponse, AppError> {
    require_super_admin(&current)?;
    service::delete(&state.pool, id, &ctx).await?;
    Ok(Json(json!({ "success": true })))
}

fn require_super_admin(current: &AuthUser) -> Result<(), AppError> {
    if current.role == "super_admin" {
        Ok(())
    } else {
        Err(AppError::Forbidden("仅超级管理员可管理能力签名者".into()))
    }
}
