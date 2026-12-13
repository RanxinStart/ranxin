use std::io::{Cursor, Read, Write};

use axum::{
    body::to_bytes,
    extract::{Path, Query, Request, State},
    http::{header, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Extension, Json,
};
use ranxin_skill::{
    folders::Target,
    package::{read_package, sha256, valid_name, valid_version, MAX_PACKAGE},
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};

use super::{handler::permit, service};
use crate::{
    error::{Error, Result},
    modules::auth::{middleware::require_editor, model::User},
    state::AppState,
};

const MAX_SKILLS: usize = 99;

#[derive(Serialize, Deserialize)]
struct Manifest {
    format: u8,
    skills: Vec<Entry>,
}

#[derive(Serialize, Deserialize)]
struct Entry {
    name: String,
    version: String,
    tags: Vec<String>,
    sha256: String,
}

impl Entry {
    fn path(&self) -> String {
        format!("{}-{}.skill", self.name, self.version)
    }
}

#[derive(Serialize, utoipa::ToSchema)]
pub struct ImportItem {
    name: String,
    version: String,
    #[schema(value_type = Option<String>, format = "uuid")]
    draft_id: Option<Uuid>,
    published: bool,
    error: Option<String>,
}

pub async fn export(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(id): Path<Uuid>,
) -> Result<Response> {
    export_bundle(&state, user.user_id, id).await
}

pub async fn export_bundle(state: &AppState, actor: i32, id: Uuid) -> Result<Response> {
    let _permit = permit(state)?;
    let releases = service::catalog(state, None, &[], Some(id)).await?;
    if releases.is_empty() {
        return Err(Error::bad("此文件夹没有已发布技能"));
    }
    if releases.len() > MAX_SKILLS {
        return Err(Error::bad("每个导出包最多包含 99 个技能"));
    }
    let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
    let mut manifest = Manifest {
        format: 1,
        skills: Vec::new(),
    };
    let mut remaining = MAX_PACKAGE - 256 * 1024;
    for release in releases {
        let entry = Entry {
            name: release.name,
            version: release.version,
            tags: release.tags,
            sha256: release.sha256,
        };
        let bytes =
            service::download(state, actor, release.file_id, &entry.sha256, &entry.path()).await?;
        remaining = remaining
            .checked_sub(bytes.len())
            .ok_or_else(|| Error::bad("文件夹导出包超过 16 MiB"))?;
        zip.start_file(entry.path(), SimpleFileOptions::default())
            .map_err(bundle_error)?;
        zip.write_all(&bytes).map_err(bundle_error)?;
        manifest.skills.push(entry);
    }
    zip.start_file("manifest.json", SimpleFileOptions::default())
        .map_err(bundle_error)?;
    serde_json::to_writer(&mut zip, &manifest).map_err(bundle_error)?;
    let archive = zip.finish().map_err(bundle_error)?.into_inner();
    let digest = sha256(&archive);
    let mut response = (
        [
            (header::CONTENT_TYPE, "application/zip"),
            (
                header::CONTENT_DISPOSITION,
                "attachment; filename=\"ranxin-skill-folder.zip\"",
            ),
            (header::CACHE_CONTROL, "no-store"),
        ],
        archive,
    )
        .into_response();
    response.headers_mut().insert(
        "x-rx-sha256",
        HeaderValue::from_str(&digest)
            .map_err(|_| Error::unavailable("无法生成文件夹导出包摘要"))?,
    );
    Ok(response)
}

#[derive(Deserialize)]
pub struct ImportQuery {
    fallback_tags: Option<String>,
}

pub async fn import(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Path(id): Path<Uuid>,
    Query(query): Query<ImportQuery>,
    request: Request,
) -> Result<Json<Vec<ImportItem>>> {
    require_editor(&user)?;
    let _permit = permit(&state)?;
    let bytes = to_bytes(request.into_body(), MAX_PACKAGE)
        .await
        .map_err(|_| {
            Error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "文件夹导入包最多 16 MiB".into(),
            )
        })?;
    Ok(Json(
        import_bundle(
            &state,
            user.user_id,
            id,
            query.fallback_tags.as_deref(),
            bytes,
        )
        .await?,
    ))
}

pub async fn import_bundle(
    state: &AppState,
    actor: i32,
    id: Uuid,
    fallback_tags: Option<&str>,
    bytes: axum::body::Bytes,
) -> Result<Vec<ImportItem>> {
    if bytes.len() > MAX_PACKAGE {
        return Err(Error(
            StatusCode::PAYLOAD_TOO_LARGE,
            "文件夹导入包最多 16 MiB".into(),
        ));
    }
    let fallback_tags = ranxin_skill::tags::parse(fallback_tags, false).map_err(Error::bad)?;
    let packages = tokio::task::spawn_blocking(move || parse(bytes, &fallback_tags))
        .await
        .map_err(|_| Error::unavailable("无法读取文件夹导入包"))??;
    let mut items = Vec::new();
    for (entry, bytes) in packages {
        let result = import_entry(
            state,
            actor,
            id,
            &entry.name,
            entry.version.clone(),
            entry.tags,
            bytes,
        )
        .await;
        let (draft_id, published, error) = match result {
            Ok(uploaded) => (Some(uploaded.draft.id), uploaded.published, None),
            Err(error) => (None, false, Some(error.1)),
        };
        items.push(ImportItem {
            name: entry.name,
            version: entry.version,
            draft_id,
            published,
            error,
        });
    }
    Ok(items)
}

async fn import_entry(
    state: &AppState,
    actor: i32,
    folder_id: Uuid,
    name: &str,
    version: String,
    tags: Vec<String>,
    bytes: Vec<u8>,
) -> Result<super::model::Uploaded> {
    match service::resolve(state, name, Some(&version)).await {
        Ok(_) => return Err(Error(StatusCode::CONFLICT, "该版本已经发布".into())),
        Err(error) if error.0 != StatusCode::NOT_FOUND => return Err(error),
        Err(_) => {}
    }
    service::upload(
        state,
        actor,
        version,
        tags,
        Target::Existing(folder_id),
        bytes.into(),
    )
    .await
}

fn parse(bytes: axum::body::Bytes, fallback_tags: &[String]) -> Result<Vec<(Entry, Vec<u8>)>> {
    let mut zip = ZipArchive::new(Cursor::new(bytes)).map_err(bundle_error)?;
    if zip.len() > MAX_SKILLS + 1 {
        return Err(Error::bad("文件夹导入包条目过多"));
    }
    let mut encoded = Vec::new();
    zip.by_name("manifest.json")
        .map_err(bundle_error)?
        .take(256 * 1024 + 1)
        .read_to_end(&mut encoded)
        .map_err(bundle_error)?;
    if encoded.len() > 256 * 1024 {
        return Err(Error::bad("文件夹清单过大"));
    }
    let manifest: Manifest = serde_json::from_slice(&encoded).map_err(bundle_error)?;
    if manifest.format != 1 || manifest.skills.is_empty() || manifest.skills.len() + 1 != zip.len()
    {
        return Err(Error::bad("文件夹清单与 ZIP 内容不一致"));
    }
    let mut names = std::collections::HashSet::new();
    let mut remaining = MAX_PACKAGE;
    let mut entries = Vec::new();
    for mut entry in manifest.skills {
        if !valid_name(&entry.name)
            || !valid_version(&entry.version)
            || !names.insert(entry.name.clone())
        {
            return Err(Error::bad("文件夹清单包含无效或重复的技能名称"));
        }
        if entry.tags.is_empty() {
            if fallback_tags.is_empty() {
                return Err(Error::bad("导入包中有旧技能未打标签，请选择旧技能补用标签"));
            }
            entry.tags = fallback_tags.to_vec();
        } else {
            entry.tags = ranxin_skill::tags::validate(&entry.tags, true).map_err(Error::bad)?;
        }
        let mut payload = Vec::new();
        zip.by_name(&entry.path())
            .map_err(bundle_error)?
            .take(remaining as u64 + 1)
            .read_to_end(&mut payload)
            .map_err(bundle_error)?;
        remaining = remaining
            .checked_sub(payload.len())
            .ok_or_else(|| Error::bad("文件夹展开后的包超过 16 MiB"))?;
        if sha256(&payload) != entry.sha256
            || read_package(&payload).map_err(Error::bad)?.info.name != entry.name
        {
            return Err(Error::bad("技能包的摘要或名称与清单不一致"));
        }
        entries.push((entry, payload));
    }
    Ok(entries)
}

fn bundle_error(_: impl std::fmt::Display) -> Error {
    Error::bad("无法处理技能文件夹 ZIP")
}
