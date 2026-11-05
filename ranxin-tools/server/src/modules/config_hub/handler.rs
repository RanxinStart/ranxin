use axum::{
    extract::{Extension, Path, Query, State},
    routing::{get, patch, post, put},
    Json, Router,
};
use serde::Serialize;

use crate::error::AppError;
use crate::modules::auth::model::CurrentUser;
use crate::AppState;

use super::model::*;
use super::service;

/// 管理端接口统一要求登录，即使 tools 默认在公开应用白名单内。
fn require_login(user: Option<Extension<CurrentUser>>) -> Result<(), AppError> {
    match user {
        Some(Extension(CurrentUser::User { .. })) => Ok(()),
        _ => Err(AppError::Unauthorized("请先登录".to_string())),
    }
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/configs", get(list_configs).post(create_config))
        .route(
            "/configs/{id}",
            get(get_config).patch(update_config).delete(delete_config),
        )
        .route("/configs/{id}/content", put(save_content))
        .route("/configs/{id}/validate", post(validate_content))
        .route("/configs/{id}/revisions", get(list_revisions))
        .route("/configs/{id}/revisions/{rid}", get(get_revision))
        .route("/configs/{id}/diff", get(diff_revisions))
        .route("/configs/{id}/restore", post(restore_revision))
        .route(
            "/configs/{id}/outputs",
            get(list_outputs).post(create_output),
        )
        .route("/outputs/{id}", patch(update_output).delete(delete_output))
        .route("/outputs/{id}/preview", post(preview_output))
        .route(
            "/outputs/{id}/tokens",
            get(list_output_tokens).post(create_output_token),
        )
        .route("/tokens/{id}/rotate", post(rotate_token))
        .route("/tokens/{id}/revoke", post(revoke_token))
        .route("/formats", get(list_formats))
}

async fn list_configs(
    State(state): State<AppState>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Vec<ConfigSummary>>, AppError> {
    require_login(user)?;
    Ok(Json(service::list_configs(&state.db_pool).await?))
}

async fn get_config(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<ConfigDetail>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::get_config_detail(&state.db_pool, &state.config, id).await?,
    ))
}

async fn create_config(
    State(state): State<AppState>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<CreateConfigReq>,
) -> Result<Json<ConfigDetail>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::create_config(&state.db_pool, &state.config, req).await?,
    ))
}

async fn update_config(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<UpdateConfigReq>,
) -> Result<Json<ConfigDetail>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::update_config(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn delete_config(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Message>, AppError> {
    require_login(user)?;
    service::delete_config(&state.db_pool, id).await?;
    Ok(Json(Message { ok: true }))
}

async fn save_content(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<SaveContentReq>,
) -> Result<Json<SaveResult>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::save_content(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn validate_content(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<ValidateContentReq>,
) -> Result<Json<ValidateResult>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::validate_content(&state.db_pool, id, req).await?,
    ))
}

async fn list_revisions(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Vec<RevisionSummary>>, AppError> {
    require_login(user)?;
    Ok(Json(service::list_revisions(&state.db_pool, id).await?))
}

async fn get_revision(
    State(state): State<AppState>,
    Path((id, rid)): Path<(i64, i64)>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<RevisionDetail>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::get_revision(&state.db_pool, id, rid).await?,
    ))
}

async fn diff_revisions(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    Query(query): Query<DiffQuery>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<DiffResult>, AppError> {
    require_login(user)?;
    let diff = service::diff_revisions(&state.db_pool, id, query.from, query.to).await?;
    Ok(Json(DiffResult { diff }))
}

async fn restore_revision(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<RestoreReq>,
) -> Result<Json<SaveResult>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::restore_revision(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn list_outputs(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Vec<OutputView>>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::list_outputs(&state.db_pool, &state.config, id).await?,
    ))
}

async fn create_output(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<CreateOutputReq>,
) -> Result<Json<OutputView>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::create_output(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn update_output(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<UpdateOutputReq>,
) -> Result<Json<OutputView>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::update_output(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn delete_output(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Message>, AppError> {
    require_login(user)?;
    service::delete_output(&state.db_pool, id).await?;
    Ok(Json(Message { ok: true }))
}

async fn preview_output(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<PreviewReq>,
) -> Result<Json<PreviewResult>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::preview_output(&state.db_pool, id, req).await?,
    ))
}

async fn list_output_tokens(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Vec<TokenView>>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::list_output_tokens(&state.db_pool, &state.config, id).await?,
    ))
}

async fn create_output_token(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
    Json(req): Json<CreateTokenReq>,
) -> Result<Json<TokenView>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::create_output_token(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn rotate_token(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<TokenView>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::rotate_token(&state.db_pool, &state.config, id).await?,
    ))
}

async fn revoke_token(
    State(state): State<AppState>,
    Path(id): Path<i64>,
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<TokenView>, AppError> {
    require_login(user)?;
    Ok(Json(
        service::revoke_token(&state.db_pool, &state.config, id).await?,
    ))
}

async fn list_formats(
    user: Option<Extension<CurrentUser>>,
) -> Result<Json<Vec<FormatInfo>>, AppError> {
    require_login(user)?;
    Ok(Json(service::formats()))
}

#[derive(Debug, Serialize)]
struct Message {
    ok: bool,
}

#[derive(Debug, Serialize)]
struct DiffResult {
    diff: String,
}
