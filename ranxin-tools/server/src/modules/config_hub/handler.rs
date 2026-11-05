use axum::{
    extract::{Extension, Path, Query, State},
    routing::{get, post},
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::AppError;
use crate::modules::auth::model::CurrentUser;
use crate::AppState;

use super::model::*;
use super::{format, service};

/// 管理端鉴权：secured_paths 已在中间件层强制 JWT；
/// 这里再做一次身份确认，避免开发模式或配置遗漏造成匿名写操作。
fn require_login(state: &AppState, user: &CurrentUser) -> Result<(), AppError> {
    if state.config.jwt_secret.is_empty() {
        return Ok(());
    }
    match user {
        CurrentUser::User { .. } => Ok(()),
        CurrentUser::Public => Err(AppError::Unauthorized("需要登录后操作配置".into())),
    }
}

#[derive(Debug, Deserialize)]
struct SnippetListQuery {
    kind: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DiffQuery {
    base: Option<i64>,
}

pub fn admin_routes() -> Router<AppState> {
    Router::new()
        .route("/snippets", get(list_snippets).post(create_snippet))
        .route(
            "/snippets/{id}",
            get(get_snippet).put(update_snippet).delete(delete_snippet),
        )
        .route("/snippets/{id}/versions", get(list_snippet_versions))
        .route("/snippets/{id}/rollback", post(rollback_snippet))
        .route("/profiles", get(list_profiles).post(create_profile))
        .route(
            "/profiles/{id}",
            get(get_profile).put(update_profile).delete(delete_profile),
        )
        .route("/profiles/{id}/render", post(render_profile))
        .route("/profiles/{id}/validate", post(validate_profile))
        .route("/profiles/{id}/publish", post(publish_profile))
        .route("/profiles/{id}/versions", get(list_profile_versions))
        .route("/profiles/{id}/versions/{vid}/diff", get(diff_profile_version))
        .route("/profiles/{id}/rollback", post(rollback_profile))
        .route("/validate", post(validate_text))
        .route("/import", post(import_text))
        .route("/tokens", get(list_tokens).post(create_token))
        .route("/tokens/{id}/revoke", post(revoke_token))
        .route("/tokens/{id}/rotate", post(rotate_token))
        .route("/formats", get(list_formats))
}

// ============================================================
// Snippet
// ============================================================

async fn list_snippets(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Query(query): Query<SnippetListQuery>,
) -> Result<Json<Vec<Snippet>>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::list_snippets(&state.db_pool, query.kind.as_deref()).await?,
    ))
}

async fn get_snippet(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Snippet>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(service::get_snippet(&state.db_pool, id).await?))
}

async fn create_snippet(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Json(req): Json<CreateSnippetReq>,
) -> Result<Json<Snippet>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(service::create_snippet(&state.db_pool, req).await?))
}

async fn update_snippet(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
    Json(req): Json<UpdateSnippetReq>,
) -> Result<Json<Snippet>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::update_snippet(&state.db_pool, id, req).await?,
    ))
}

async fn delete_snippet(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Value>, AppError> {
    require_login(&state, &user)?;
    service::delete_snippet(&state.db_pool, id).await?;
    Ok(Json(json!({ "success": true })))
}

async fn list_snippet_versions(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Vec<SnippetVersion>>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::list_snippet_versions(&state.db_pool, id).await?,
    ))
}

async fn rollback_snippet(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
    Json(req): Json<RollbackReq>,
) -> Result<Json<Snippet>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::rollback_snippet(&state.db_pool, id, req.version_id, &req.note).await?,
    ))
}

// ============================================================
// Profile
// ============================================================

async fn list_profiles(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
) -> Result<Json<Vec<Profile>>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(service::list_profiles(&state.db_pool).await?))
}

async fn get_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Profile>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(service::get_profile(&state.db_pool, id).await?))
}

async fn create_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Json(req): Json<CreateProfileReq>,
) -> Result<Json<Profile>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::create_profile(&state.db_pool, &state.config, req).await?,
    ))
}

async fn update_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
    Json(req): Json<UpdateProfileReq>,
) -> Result<Json<Profile>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::update_profile(&state.db_pool, &state.config, id, req).await?,
    ))
}

async fn delete_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Value>, AppError> {
    require_login(&state, &user)?;
    service::delete_profile(&state.db_pool, id).await?;
    Ok(Json(json!({ "success": true })))
}

async fn render_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
    Json(req): Json<RenderOverride>,
) -> Result<Json<RenderResponse>, AppError> {
    require_login(&state, &user)?;
    let profile = service::get_profile(&state.db_pool, id).await?;
    let rendered = service::render_profile(
        &state.db_pool,
        &state.config,
        &profile,
        req.layout,
        req.variables,
    )
    .await
    .map_err(AppError::BadRequest)?;
    Ok(Json(RenderResponse { rendered }))
}

async fn validate_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
    Json(req): Json<RenderOverride>,
) -> Result<Json<ValidateResponse>, AppError> {
    require_login(&state, &user)?;
    let profile = service::get_profile(&state.db_pool, id).await?;
    let (rendered, issues) = service::validate_profile(
        &state.db_pool,
        &state.config,
        &profile,
        req.layout,
        req.variables,
    )
    .await?;
    Ok(Json(ValidateResponse { rendered, issues }))
}

async fn publish_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Value>, AppError> {
    require_login(&state, &user)?;
    let (version, issues) = service::publish_profile(&state.db_pool, &state.config, id).await?;
    Ok(Json(json!({
        "published": version.is_some(),
        "version": version,
        "issues": issues,
    })))
}

async fn list_profile_versions(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<Vec<ProfileVersion>>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::list_profile_versions(&state.db_pool, id).await?,
    ))
}

async fn diff_profile_version(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path((profile_id, version_id)): Path<(i64, i64)>,
    Query(query): Query<DiffQuery>,
) -> Result<Json<Value>, AppError> {
    require_login(&state, &user)?;
    let target = service::get_profile_version(&state.db_pool, profile_id, version_id).await?;
    let base = match query.base {
        Some(base_id) => service::get_profile_version(&state.db_pool, profile_id, base_id).await?,
        None => {
            let versions = service::list_profile_versions(&state.db_pool, profile_id).await?;
            versions
                .into_iter()
                .find(|v| v.id != target.id && v.created_at <= target.created_at)
                .ok_or_else(|| AppError::BadRequest("没有可比较的基线版本".into()))?
        }
    };
    let diff = service::unified_diff(
        &base.rendered,
        &target.rendered,
        &format!("v{}", base.id),
        &format!("v{}", target.id),
    );
    Ok(Json(json!({
        "base_id": base.id,
        "version_id": target.id,
        "diff": diff,
    })))
}

async fn rollback_profile(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
    Json(req): Json<RollbackReq>,
) -> Result<Json<ProfileVersion>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::rollback_profile(&state.db_pool, &state.config, id, req.version_id).await?,
    ))
}

// ============================================================
// 通用
// ============================================================

async fn validate_text(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Json(req): Json<ValidateTextReq>,
) -> Result<Json<Vec<Issue>>, AppError> {
    require_login(&state, &user)?;
    let _ = state;
    Ok(Json(service::validate_text(&req)?))
}

async fn import_text(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Json(req): Json<ImportReq>,
) -> Result<Json<ImportResult>, AppError> {
    require_login(&state, &user)?;
    let _ = state;
    Ok(Json(service::import_text(&req)?))
}

async fn list_formats(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
) -> Result<Json<Vec<format::FormatInfo>>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(format::formats()))
}

// ============================================================
// Token
// ============================================================

async fn list_tokens(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
) -> Result<Json<Vec<TokenView>>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(service::list_tokens(&state.db_pool).await?))
}

async fn create_token(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Json(req): Json<CreateTokenReq>,
) -> Result<Json<CreateTokenResp>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::create_token(&state.db_pool, &state.config, req).await?,
    ))
}

async fn revoke_token(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<TokenView>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(service::revoke_token(&state.db_pool, id).await?))
}

async fn rotate_token(
    State(state): State<AppState>,
    Extension(user): Extension<CurrentUser>,
    Path(id): Path<i64>,
) -> Result<Json<CreateTokenResp>, AppError> {
    require_login(&state, &user)?;
    Ok(Json(
        service::rotate_token(&state.db_pool, &state.config, id).await?,
    ))
}
