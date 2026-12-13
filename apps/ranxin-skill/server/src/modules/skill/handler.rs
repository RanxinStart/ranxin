use super::{
    model::{ArchivedSkill, Confirm, Release, Revision, Search, Uploaded},
    service,
};
use crate::{
    error::{Error, Result},
    modules::auth::{
        middleware::{require_editor, require_publisher},
        model::User,
    },
    state::AppState,
};
use axum::{
    body::to_bytes,
    extract::{FromRequest, Multipart, Path, Query, Request, State},
    http::{header, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Extension, Json,
};
use ranxin_skill::package::MAX_PACKAGE;
use uuid::Uuid;

pub async fn catalog(
    State(state): State<AppState>,
    Query(query): Query<Search>,
) -> Result<Json<Vec<Release>>> {
    let tags = ranxin_skill::tags::parse(query.tags.as_deref(), false).map_err(Error::bad)?;
    Ok(Json(
        service::catalog(&state, query.q.as_deref(), &tags, query.folder_id).await?,
    ))
}

pub async fn folders(State(state): State<AppState>) -> Result<Json<Vec<super::folder::Folder>>> {
    Ok(Json(super::folder::list(&state.pool).await?))
}

pub async fn update_folder_description(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(id): Path<Uuid>,
    Json(input): Json<FolderDescription>,
) -> Result<Json<super::folder::Folder>> {
    require_editor(&user)?;
    Ok(Json(service::update_folder_description(&state, id, &input.description, user.user_id).await?))
}

#[derive(serde::Deserialize)]
pub struct FolderDescription {
    description: String,
}

pub async fn update_skill_tags(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(name): Path<String>,
    Json(tags): Json<Vec<String>>,
) -> Result<Json<Vec<String>>> {
    require_editor(&user)?;
    Ok(Json(service::update_skill_tags(&state, &name, &tags, user.user_id).await?))
}

pub async fn tag_catalog() -> Json<&'static [ranxin_skill::tags::Tag]> {
    Json(ranxin_skill::tags::TAGS)
}

pub async fn resolve(
    State(state): State<AppState>,
    Path(name): Path<String>,
    Query(query): Query<Search>,
) -> Result<Json<Release>> {
    Ok(Json(
        service::resolve(&state, &name, query.version.as_deref()).await?,
    ))
}

pub async fn history(
    State(state): State<AppState>,
    Path(name): Path<String>,
) -> Result<Json<Vec<Release>>> {
    Ok(Json(service::history(&state, &name).await?))
}

pub async fn revisions(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Query(query): Query<Search>,
) -> Result<Json<Vec<Revision>>> {
    require_editor(&user)?;
    Ok(Json(service::revisions(&state, query.folder_id).await?))
}

pub async fn archived(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Query(query): Query<Search>,
) -> Result<Json<Vec<ArchivedSkill>>> {
    require_publisher(&user)?;
    Ok(Json(service::archived(&state, query.folder_id).await?))
}

pub async fn archive(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(name): Path<String>,
) -> Result<StatusCode> {
    require_publisher(&user)?;
    service::set_archived(&state, user.user_id, &name, true).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn restore(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(name): Path<String>,
) -> Result<StatusCode> {
    require_publisher(&user)?;
    service::set_archived(&state, user.user_id, &name, false).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn upload(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(version): Path<String>,
    Query(query): Query<Search>,
    request: Request,
) -> Result<Json<Uploaded>> {
    require_editor(&user)?;
    let tags = ranxin_skill::tags::parse(query.tags.as_deref(), true).map_err(Error::bad)?;
    let destination = ranxin_skill::folders::Destination {
        folder_id: query.folder_id.map(|id| id.to_string()),
        create_folder: query.create_folder,
        folder_description: query.folder_description,
    }
    .validate()
    .map_err(Error::bad)?;
    let _permit = permit(&state)?;
    let is_folder = request
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .is_some_and(|value| value.starts_with("multipart/form-data;"));
    let bytes = if is_folder {
        folder(&state, request).await?
    } else {
        to_bytes(request.into_body(), MAX_PACKAGE)
            .await
            .map_err(|_| Error(StatusCode::PAYLOAD_TOO_LARGE, "上传文件最大 16 MiB".into()))?
    };
    Ok(Json(
        service::upload(&state, user.user_id, version, tags, destination, bytes).await?,
    ))
}

async fn folder(state: &AppState, request: Request) -> Result<axum::body::Bytes> {
    let mut body = Multipart::from_request(request, state)
        .await
        .map_err(|_| Error::bad("技能目录格式无效"))?;
    let mut files = std::collections::BTreeMap::new();
    let mut remaining = MAX_PACKAGE;
    while let Some(mut field) = body
        .next_field()
        .await
        .map_err(|_| Error::bad("技能目录无法读取"))?
    {
        let path = field
            .name()
            .filter(|path| path.len() <= 240)
            .ok_or_else(|| Error::bad("技能目录含无效路径"))?
            .to_string();
        if files.len() == 256 || files.contains_key(&path) {
            return Err(Error::bad("技能目录文件过多或重名"));
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = field
            .chunk()
            .await
            .map_err(|_| Error::bad("技能目录文件无法读取"))?
        {
            if chunk.len() > remaining || bytes.len() + chunk.len() > 8 * 1024 * 1024 {
                return Err(Error(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "技能目录超出大小限制".into(),
                ));
            }
            remaining -= chunk.len();
            bytes.extend_from_slice(&chunk);
        }
        files.insert(path, bytes);
    }
    let zip = tokio::task::spawn_blocking(move || ranxin_skill::package::from_folder(files))
        .await
        .map_err(|_| Error::unavailable("技能目录打包失败"))?
        .map_err(Error::bad)?;
    Ok(zip.into())
}

pub async fn publish(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(id): Path<Uuid>,
    Json(confirm): Json<Confirm>,
) -> Result<StatusCode> {
    require_publisher(&user)?;
    service::publish(&state, user.user_id, id, &confirm.sha256).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete_draft(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode> {
    require_editor(&user)?;
    service::delete_draft(&state, user.user_id, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn activate(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path((name, version)): Path<(String, String)>,
) -> Result<StatusCode> {
    require_publisher(&user)?;
    service::activate(&state, user.user_id, &name, &version).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(serde::Serialize)]
pub struct SkillDocument {
    version: String,
    document: String,
    resources: Vec<String>,
}

pub async fn document(
    State(state): State<AppState>,
    Path((name, version)): Path<(String, String)>,
) -> Result<Json<SkillDocument>> {
    let release = service::resolve(&state, &name, Some(&version)).await?;
    let (document, resources) = service::read_document(&state, &release).await?;
    Ok(Json(SkillDocument { version: release.version, document, resources }))
}

pub async fn download(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path((name, version)): Path<(String, String)>,
) -> Result<Response> {
    let permit = permit(&state)?;
    let release = service::resolve(&state, &name, Some(&version)).await?;
    let bytes = service::download(
        &state,
        user.user_id,
        release.file_id,
        &release.sha256,
        &format!("{name}/{version}"),
    )
    .await?;
    Ok(attachment(name, version, bytes, permit))
}

pub async fn preview(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(id): Path<Uuid>,
) -> Result<Response> {
    require_editor(&user)?;
    let permit = permit(&state)?;
    let draft = service::revision(&state, id).await?;
    let bytes = service::download(
        &state,
        user.user_id,
        draft.file_id,
        &draft.sha256,
        &id.to_string(),
    )
    .await?;
    Ok(attachment(draft.name, draft.version, bytes, permit))
}

pub(in crate::modules) fn permit(state: &AppState) -> Result<tokio::sync::OwnedSemaphorePermit> {
    state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error(StatusCode::TOO_MANY_REQUESTS, "技能包处理繁忙".into()))
}

pub(in crate::modules) fn attachment(
    name: String,
    version: String,
    bytes: Vec<u8>,
    permit: tokio::sync::OwnedSemaphorePermit,
) -> Response {
    let disposition =
        HeaderValue::from_str(&format!("attachment; filename=\"{name}-{version}.skill\""))
            .expect("validated package name");
    (
        [
            (
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/octet-stream"),
            ),
            (header::CONTENT_DISPOSITION, disposition),
            (header::CACHE_CONTROL, HeaderValue::from_static("no-store")),
        ],
        axum::body::Bytes::from_owner(Payload {
            bytes,
            _permit: permit,
        }),
    )
        .into_response()
}

struct Payload {
    bytes: Vec<u8>,
    _permit: tokio::sync::OwnedSemaphorePermit,
}

impl AsRef<[u8]> for Payload {
    fn as_ref(&self) -> &[u8] {
        &self.bytes
    }
}
