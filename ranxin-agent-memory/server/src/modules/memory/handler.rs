use super::{
    model::{
        CreateDecision, CreateMemory, FeedbackRequest, ListQuery, Memory, Page, ProjectQuery,
        SearchQuery,
    },
    service,
};
use crate::{
    error::AppError,
    extract::{Json, Path, Query},
    modules::auth::model::AuthIdentity,
    state::AppState,
};
use axum::{extract::State, Extension, Json as ResponseJson};
use serde_json::{json, Value};
use uuid::Uuid;

fn audit(identity: &AuthIdentity, action: &'static str, id: Option<Uuid>) {
    tracing::info!(event="audit", subject=%identity.subject, action, ?id, "Memory write");
}

pub async fn add(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Json(input): Json<CreateMemory>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::add(&state, input, &identity.label).await?;
    audit(&identity, "memory.add", None);
    Ok(ResponseJson(result))
}

pub async fn add_direct(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Json(input): Json<CreateMemory>,
) -> Result<ResponseJson<Uuid>, AppError> {
    let id = service::add_direct(&state, input, &identity.label).await?;
    audit(&identity, "memory.add_direct", Some(id));
    Ok(ResponseJson(id))
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<ListQuery>,
) -> Result<ResponseJson<Page<Memory>>, AppError> {
    Ok(ResponseJson(
        service::list(&state, &query.filter, query.limit, query.offset).await?,
    ))
}

pub async fn search(
    State(state): State<AppState>,
    Query(query): Query<SearchQuery>,
) -> Result<ResponseJson<Value>, AppError> {
    Ok(ResponseJson(
        json!({"results": service::search(&state, &query.filter, None, query.q, query.limit).await?}),
    ))
}

pub async fn delete(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Path(id): Path<Uuid>,
    Query(query): Query<ProjectQuery>,
) -> Result<ResponseJson<Value>, AppError> {
    service::delete(&state.pool, &query.project_name, id).await?;
    audit(&identity, "memory.delete", Some(id));
    Ok(ResponseJson(json!({"message":"Memory deleted"})))
}

pub async fn delete_all(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Query(query): Query<ProjectQuery>,
) -> Result<ResponseJson<Value>, AppError> {
    let count = service::delete_all(&state.pool, &query.project_name).await?;
    audit(&identity, "memory.delete_all", None);
    Ok(ResponseJson(
        json!({"message": format!("Deleted {count} memories"), "count": count}),
    ))
}

pub async fn feedback(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Path(id): Path<Uuid>,
    Json(input): Json<FeedbackRequest>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::feedback(&state.pool, id, input.rating).await?;
    audit(&identity, "memory.feedback", Some(id));
    Ok(ResponseJson(result))
}

pub async fn philosophy(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Json(input): Json<CreateMemory>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::add_kind(
        &state,
        input,
        &identity.label,
        "design_philosophy",
        "philosophy",
        "philosophy",
    )
    .await?;
    audit(&identity, "memory.philosophy", None);
    Ok(ResponseJson(result))
}

pub async fn decision(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Json(input): Json<CreateDecision>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::add_decision(&state, input, &identity.label).await?;
    audit(&identity, "memory.decision", None);
    Ok(ResponseJson(result))
}

pub async fn episodic(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Json(input): Json<CreateMemory>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::add_kind(
        &state,
        input,
        &identity.label,
        "episodic_memory",
        "session",
        "episodic",
    )
    .await?;
    audit(&identity, "memory.episodic", None);
    Ok(ResponseJson(result))
}
