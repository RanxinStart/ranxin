use super::{
    model::{ServiceRequest, ToolQuery},
    service,
};
use crate::{
    error::{AppError, AppResult},
    extractors::AuditContext,
    modules::auth::model::AuthUser,
    state::AppState,
};
use axum::{
    extract::{Extension, Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde_json::json;

fn require_admin(user: &AuthUser) -> AppResult<()> {
    if user.role != "super_admin" {
        return Err(AppError::Forbidden(
            "仅 super_admin 可管理 MCP 注册信息".into(),
        ));
    }
    Ok(())
}
pub async fn list(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    Ok(Json(
        json!({"success":true,"data":service::list(&state.pool).await?}),
    ))
}
pub async fn get(
    State(state): State<AppState>,
    Path(id): Path<i64>,
) -> AppResult<impl IntoResponse> {
    Ok(Json(
        json!({"success":true,"data":service::get(&state.pool,id).await?}),
    ))
}
pub async fn create(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    ctx: AuditContext,
    Json(request): Json<ServiceRequest>,
) -> AppResult<impl IntoResponse> {
    require_admin(&user)?;
    Ok((
        StatusCode::CREATED,
        Json(json!({"success":true,"data":service::create(&state.pool,request,&ctx).await?})),
    ))
}
pub async fn update(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    Path(id): Path<i64>,
    ctx: AuditContext,
    Json(request): Json<ServiceRequest>,
) -> AppResult<impl IntoResponse> {
    require_admin(&user)?;
    Ok(Json(
        json!({"success":true,"data":service::update(&state.pool,id,request,&ctx).await?}),
    ))
}
pub async fn tools(
    State(state): State<AppState>,
    Query(query): Query<ToolQuery>,
) -> AppResult<impl IntoResponse> {
    Ok(Json(
        json!({"success":true,"data":service::tools(&state.pool,query.service_id).await?}),
    ))
}

pub async fn unregister(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    Path(id): Path<i64>,
    ctx: AuditContext,
) -> AppResult<impl IntoResponse> {
    require_admin(&user)?;
    service::unregister(&state.pool, id, &ctx).await?;
    Ok(Json(json!({"success":true})))
}
pub async fn connection_targets(State(state): State<AppState>) -> AppResult<impl IntoResponse> {
    let mut targets =
        service::connection_targets(&state.pool, &state.config.oauth_resources).await?;
    let profiles = sqlx::query_as::<_, super::governance::Profile>(
        "SELECT * FROM mcp_profiles WHERE enabled ORDER BY slug",
    )
    .fetch_all(&state.pool)
    .await?;
    for p in profiles {
        let endpoint = format!("{}/mcp/profiles/{}", state.config.oauth_issuer, p.slug);
        targets.push(super::model::ConnectionTarget {
            value: format!("profile-{}", p.id),
            label: p.name,
            desc: p.description,
            endpoint: endpoint.clone(),
            resource: endpoint,
            target: String::new(),
            server_name: format!("ranxin-{}", p.slug),
            registered: true,
        });
    }
    Ok(Json(json!({"success":true,"data":targets})))
}
