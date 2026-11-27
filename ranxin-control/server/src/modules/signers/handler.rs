use axum::{
    extract::{Extension, Path, State},
    http::{header, HeaderMap},
    response::IntoResponse,
    Json,
};
use serde_json::json;
use uuid::Uuid;

use crate::{
    error::AppError, extractors::AuditContext, modules::auth::model::AuthUser, state::AppState,
};

use super::model::{CreateRequest, RegisterRequest, TouchRequest, UpdateRequest};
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

/// 客户端自注册：公开接口，按 IP 限速，5 分钟内可认领。
pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    ctx: AuditContext,
    Json(req): Json<RegisterRequest>,
) -> Result<impl IntoResponse, AppError> {
    let ip = ctx
        .ip_address
        .clone()
        .unwrap_or_else(|| "unknown".to_string());
    if !state.signer_registrations.allow(&ip).await {
        return Err(AppError::TooManyRequests("注册过于频繁，请稍后再试".into()));
    }
    let user_agent = headers
        .get(header::USER_AGENT)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.chars().take(512).collect::<String>());
    let data = service::register(
        &state.pool,
        req,
        &state.config.public_url,
        ctx.ip_address,
        user_agent,
    )
    .await?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "success": true, "data": data })),
    ))
}

pub async fn claim_info(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    Path(keyid): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let data = service::claim_info(&state.pool, keyid, current.user_id).await?;
    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "success": true, "data": data })),
    ))
}

pub async fn claim(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Path(keyid): Path<Uuid>,
) -> Result<impl IntoResponse, AppError> {
    let data = service::claim(&state.pool, keyid, current.user_id, &ctx).await?;
    Ok(Json(json!({ "success": true, "data": data })))
}

pub async fn activate(
    State(state): State<AppState>,
    Extension(current): Extension<AuthUser>,
    ctx: AuditContext,
    Path(id): Path<i32>,
) -> Result<impl IntoResponse, AppError> {
    let data = service::activate(
        &state.pool,
        id,
        current.user_id,
        current.role == "super_admin",
        &ctx,
    )
    .await?;
    Ok(Json(json!({ "success": true, "data": data })))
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
