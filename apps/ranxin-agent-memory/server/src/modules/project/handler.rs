use super::{
    model::{
        CreateProject, DeleteQuery, DocumentDetail, ListQuery, Project, SearchRequest,
        UploadDocument,
    },
    service,
};
use crate::{
    error::AppError,
    extract::{Json, Path, Query},
    modules::{auth::model::AuthIdentity, memory::model::Page},
    state::AppState,
};
use axum::{extract::State, Extension, Json as ResponseJson};
use serde_json::{json, Value};

fn audit(identity: &AuthIdentity, action: &'static str, name: &str) {
    tracing::info!(event="audit",subject=%identity.subject,action,project=name,"Project write");
}

pub async fn list(
    State(state): State<AppState>,
    Query(query): Query<ListQuery>,
) -> Result<ResponseJson<Page<Project>>, AppError> {
    Ok(ResponseJson(
        service::list(&state.pool, query.limit, query.offset).await?,
    ))
}

pub async fn create(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Json(input): Json<CreateProject>,
) -> Result<ResponseJson<Value>, AppError> {
    let project = service::create(&state.pool, &input.name, &input.description).await?;
    audit(&identity, "project.create", &project.name);
    Ok(ResponseJson(
        json!({"id":project.id,"name":project.name,"description":project.description,"created_at":project.created_at}),
    ))
}

pub async fn delete(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Path(name): Path<String>,
) -> Result<ResponseJson<Value>, AppError> {
    service::delete(&state.pool, &name).await?;
    audit(&identity, "project.delete", &name);
    Ok(ResponseJson(
        json!({"message":format!("Project '{name}' deleted")}),
    ))
}

pub async fn upload(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Path(name): Path<String>,
    Json(input): Json<UploadDocument>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::upload(&state, &name, input, &identity.label).await?;
    audit(&identity, "project.document.upload", &name);
    Ok(ResponseJson(result))
}

pub async fn documents(
    State(state): State<AppState>,
    Path(name): Path<String>,
    Query(query): Query<ListQuery>,
) -> Result<ResponseJson<Value>, AppError> {
    Ok(ResponseJson(
        service::documents(
            &state.pool,
            &name,
            query.limit,
            query.offset,
            query.status.as_deref(),
        )
        .await?,
    ))
}

pub async fn search(
    State(state): State<AppState>,
    Path(name): Path<String>,
    Json(input): Json<SearchRequest>,
) -> Result<ResponseJson<Value>, AppError> {
    Ok(ResponseJson(
        json!({"results":service::search(&state,&name,input).await?}),
    ))
}

pub async fn detail(
    State(state): State<AppState>,
    Path((name, id)): Path<(String, String)>,
) -> Result<ResponseJson<DocumentDetail>, AppError> {
    Ok(ResponseJson(
        service::detail(&state.pool, &name, &id).await?,
    ))
}

pub async fn delete_document(
    State(state): State<AppState>,
    Extension(identity): Extension<AuthIdentity>,
    Path((name, id)): Path<(String, String)>,
    Query(query): Query<DeleteQuery>,
) -> Result<ResponseJson<Value>, AppError> {
    let result = service::delete_document(&state.pool, &name, &id, query.whole_doc).await?;
    audit(&identity, "project.document.delete", &name);
    Ok(ResponseJson(result))
}
