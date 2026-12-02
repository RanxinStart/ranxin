use crate::{
    error::{Error, ErrorBody, Result},
    modules::skill::{
        bundle::{self, ImportItem},
        folder::{self, Folder},
        model::{ArchivedSkill, Release, Revision, Uploaded},
        service, storage,
    },
    state::AppState,
};
use axum::{
    body::{Body, Bytes},
    extract::{FromRequestParts, Query, State},
    http::{header, request::Parts, HeaderMap, HeaderValue, StatusCode, Uri},
    response::{IntoResponse, Response},
    Json,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use ranxin_skill::package::read_package;
use serde::de::DeserializeOwned;
use uuid::Uuid;

use super::schema::{
    ActivateVersion, CheckedSkill, CreateFolder, CreatedFolder, DraftRef, FolderFilter, FolderList, FolderRef,
    UpdateFolderDescription, UpdateSkillTags, ImportBundleQuery, LoadedSkill, MoveSkill, MovedSkill, PublishDraft, RenameFolder,
    SearchSkills, SkillName, SkillPackageBytes, SkillRef, SkillSearchResult, UploadSkillQuery,
};
use super::sign::{Principal, Verifier};

// ─── 原始请求体 ───────────────────────────────────────────────────────────

/// 原始请求体。验签需要字节原文，不能先反序列化；实现 ToSchema 只是为了让
/// utoipa 能从 handler 签名推导路径文档（upload_skill 的体是二进制）。
#[derive(utoipa::ToSchema)]
pub struct RawBody(pub Vec<u8>);

impl<S: Send + Sync> axum::extract::FromRequest<S> for RawBody {
    type Rejection = Error;

    async fn from_request(
        req: axum::extract::Request,
        state: &S,
    ) -> std::result::Result<Self, Self::Rejection> {
        let bytes = Bytes::from_request(req, state).await.map_err(|error| {
            if error.status() == StatusCode::PAYLOAD_TOO_LARGE {
                Error(StatusCode::PAYLOAD_TOO_LARGE, "请求体超过大小限制".into())
            } else {
                Error::bad("无法读取请求体")
            }
        })?;
        Ok(RawBody(bytes.to_vec()))
    }
}

/// 查询参数。解析失败时返回统一的 `{"error": ...}`，而不是 axum 默认的纯文本 400。
pub struct ApiQuery<T>(pub T);

impl<S, T> FromRequestParts<S> for ApiQuery<T>
where
    T: DeserializeOwned,
    S: Send + Sync,
{
    type Rejection = Error;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &S,
    ) -> std::result::Result<Self, Self::Rejection> {
        let Query(value) = Query::<T>::from_request_parts(parts, state)
            .await
            .map_err(|error| Error::bad(format!("参数无效: {error}")))?;
        Ok(ApiQuery(value))
    }
}

// ─── 验签 ─────────────────────────────────────────────────────────────────

/// 拿原始请求体验签，再交给能力实现。签名覆盖字节，不能先解析。
async fn authorize(
    state: &AppState,
    headers: &HeaderMap,
    uri: &Uri,
    body: &[u8],
) -> Result<Principal> {
    let verifier: &Verifier = state
        .signer
        .as_deref()
        .ok_or_else(|| Error(StatusCode::SERVICE_UNAVAILABLE, "能力签名未配置".into()))?;
    let principal = header(headers, "x-rx-principal")?;
    let canon = header(headers, "x-rx-canon")?;
    let signature = header(headers, "x-rx-sig")?;
    // 查询串参与签名：upload_skill 的版本、标签与目标文件夹都在里面。
    let target = uri
        .path_and_query()
        .map(|value| value.as_str())
        .unwrap_or_else(|| uri.path());
    let caller = verifier.verify(principal, "POST", target, body, canon, signature)?;
    let http = state.http.clone();
    let who = caller.name.clone();
    let toucher = verifier_clone(state);
    tokio::spawn(async move {
        if let Some(toucher) = toucher {
            toucher.touch(&http, &who).await;
        }
    });
    tracing::info!(
        principal = %caller.name,
        user_id = caller.user_id,
        path = %target,
        "agent call accepted"
    );
    Ok(caller)
}

fn verifier_clone(state: &AppState) -> Option<std::sync::Arc<Verifier>> {
    state.signer.clone()
}

fn require_write(caller: &Principal) -> Result<()> {
    if !caller.can_write {
        return Err(Error(StatusCode::FORBIDDEN, "签名者没有写权限".into()));
    }
    Ok(())
}

fn require_publish(caller: &Principal) -> Result<()> {
    if !caller.can_publish {
        return Err(Error(
            StatusCode::FORBIDDEN,
            "此能力需要超级管理员签名权限".into(),
        ));
    }
    Ok(())
}

#[cfg(test)]
mod permission_tests {
    use super::*;

    #[test]
    fn publisher_permissions_are_distinct_from_editor_permissions() {
        let mut caller = Principal {
            name: "test".into(),
            user_id: 1,
            can_write: false,
            can_publish: false,
        };
        assert_eq!(
            require_write(&caller).err().unwrap().0,
            StatusCode::FORBIDDEN
        );
        caller.can_write = true;
        assert!(require_write(&caller).is_ok());
        assert_eq!(
            require_publish(&caller).err().unwrap().0,
            StatusCode::FORBIDDEN
        );
        caller.can_publish = true;
        assert!(require_publish(&caller).is_ok());
    }
}

fn header<'a>(headers: &'a HeaderMap, name: &str) -> Result<&'a str> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| Error(StatusCode::UNAUTHORIZED, "缺少签名请求头".into()))
}

fn parse<T: serde::de::DeserializeOwned>(body: &[u8]) -> Result<T> {
    let raw: &[u8] = if body.is_empty() { b"{}" } else { body };
    serde_json::from_slice(raw).map_err(|error| Error::bad(format!("参数无效: {error}")))
}

fn decode_folder(value: &str) -> Result<String> {
    let mut raw = value.replace('-', "+").replace('_', "/");
    while raw.len() % 4 != 0 {
        raw.push('=');
    }
    let bytes = STANDARD
        .decode(raw)
        .map_err(|_| Error::bad("create_folder 编码无效"))?;
    String::from_utf8(bytes).map_err(|_| Error::bad("create_folder 不是有效文本"))
}

// ─── 能力 ─────────────────────────────────────────────────────────────────

#[utoipa::path(
    post,
    path = "/api/agent/list_skill_versions",
    tag = "skill",
    summary = "列出已发布版本",
    description = "返回最多 100 个版本，active 标记当前启用版本。",
    request_body = SkillName,
    responses(
        (status = 200, description = "列出已发布版本成功", body = [Release]),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_skill_versions(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Vec<Release>>> {
    authorize(&state, &headers, &uri, &body.0).await?;
    let input: SkillName = parse(&body.0)?;
    Ok(Json(service::history(&state, &input.name).await?))
}

#[utoipa::path(
    post,
    path = "/api/agent/list_drafts",
    tag = "skill",
    summary = "列出待发布草稿",
    description = "返回最多 100 条最新草稿，发布时使用草稿 id 与 SHA-256。",
    request_body = FolderFilter,
    responses(
        (status = 200, description = "列出待发布草稿成功", body = [Revision]),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_drafts(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Vec<Revision>>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let input: FolderFilter = parse(&body.0)?;
    Ok(Json(service::revisions(&state, input.folder_id).await?))
}

#[utoipa::path(
    post,
    path = "/api/agent/publish_draft",
    tag = "skill",
    summary = "发布草稿",
    description = "要求超级管理员签名权限。仅发布指定 id 与摘要匹配的最新草稿。",
    request_body = PublishDraft,
    responses(
        (status = 204, description = "发布草稿成功"),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn publish_draft(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<StatusCode> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_publish(&caller)?;
    let input: PublishDraft = parse(&body.0)?;
    service::publish(&state, caller.user_id, input.draft_id, &input.sha256).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/agent/activate_skill_version",
    tag = "skill",
    summary = "启用已发布版本",
    description = "要求超级管理员签名权限。可启用历史发布版以完成回滚。",
    request_body = ActivateVersion,
    responses(
        (status = 204, description = "启用已发布版本成功"),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn activate_skill_version(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<StatusCode> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_publish(&caller)?;
    let input: ActivateVersion = parse(&body.0)?;
    service::activate(&state, caller.user_id, &input.name, &input.version).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/agent/rename_folder",
    tag = "skill",
    summary = "重命名项目文件夹",
    description = "文件夹 UUID 保持不变。共享文件夹受保护。",
    request_body = RenameFolder,
    responses(
        (status = 200, description = "重命名项目文件夹成功", body = Folder),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn rename_folder(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Folder>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let input: RenameFolder = parse(&body.0)?;
    Ok(Json(
        service::rename_folder(&state, input.folder_id, &input.name, caller.user_id).await?,
    ))
}


#[utoipa::path(
    post,
    path = "/api/agent/update_folder_description",
    tag = "skill",
    summary = "编辑文件夹描述",
    description = "填写文件夹的收录范围，包括共享文件夹。",
    request_body = UpdateFolderDescription,
    responses(
        (status = 200, description = "保存后的值", body = Folder),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者没有写权限", body = ErrorBody),
        (status = 404, description = "目标不存在", body = ErrorBody),
        (status = 409, description = "技能已归档或未发布", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn update_folder_description(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Folder>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let input: UpdateFolderDescription = parse(&body.0)?;
    Ok(Json(service::update_folder_description(&state, input.folder_id, &input.description, caller.user_id).await?))
}

#[utoipa::path(
    post,
    path = "/api/agent/update_skill_tags",
    tag = "skill",
    summary = "编辑已发布技能标签",
    description = "全量替换技能的目录标签。至少选一个预设标签，修改立即用于搜索。",
    request_body = UpdateSkillTags,
    responses(
        (status = 200, description = "保存后的值", body = Vec<String>),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者没有写权限", body = ErrorBody),
        (status = 404, description = "目标不存在", body = ErrorBody),
        (status = 409, description = "技能已归档或未发布", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn update_skill_tags(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Vec<String>>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let input: UpdateSkillTags = parse(&body.0)?;
    Ok(Json(service::update_skill_tags(&state, &input.name, &input.tags, caller.user_id).await?))
}

#[utoipa::path(
    post,
    path = "/api/agent/delete_empty_folder",
    tag = "skill",
    summary = "删除空项目文件夹",
    description = "仅允许删除无技能、无草稿且无归档技能的项目文件夹。共享文件夹受保护。",
    request_body = FolderRef,
    responses(
        (status = 204, description = "删除空项目文件夹成功"),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn delete_empty_folder(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<StatusCode> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let input: FolderRef = parse(&body.0)?;
    service::delete_empty_folder(&state, input.folder_id, caller.user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/agent/archive_skill",
    tag = "skill",
    summary = "归档技能",
    description = "要求超级管理员签名权限。归档后从发布目录隐藏，保留历史。",
    request_body = SkillName,
    responses(
        (status = 204, description = "归档技能成功"),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn archive_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<StatusCode> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_publish(&caller)?;
    let input: SkillName = parse(&body.0)?;
    service::set_archived(&state, caller.user_id, &input.name, true).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/agent/list_archived_skills",
    tag = "skill",
    summary = "列出已归档技能",
    description = "要求超级管理员签名权限。可按文件夹过滤。",
    request_body = FolderFilter,
    responses(
        (status = 200, description = "列出已归档技能成功", body = [ArchivedSkill]),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_archived_skills(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Vec<ArchivedSkill>>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_publish(&caller)?;
    let input: FolderFilter = parse(&body.0)?;
    Ok(Json(service::archived(&state, input.folder_id).await?))
}

#[utoipa::path(
    post,
    path = "/api/agent/restore_skill",
    tag = "skill",
    summary = "恢复归档技能",
    description = "要求超级管理员签名权限。恢复技能原有版本和文件夹归属。",
    request_body = SkillName,
    responses(
        (status = 204, description = "恢复归档技能成功"),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn restore_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<StatusCode> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_publish(&caller)?;
    let input: SkillName = parse(&body.0)?;
    service::set_archived(&state, caller.user_id, &input.name, false).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/agent/delete_draft",
    tag = "skill",
    summary = "删除待发布草稿",
    description = "只允许删除该版本最新的未发布草稿。",
    request_body = DraftRef,
    responses(
        (status = 204, description = "删除待发布草稿成功"),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 404, description = "目标记录不存在", body = ErrorBody),
        (status = 409, description = "目标状态冲突", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn delete_draft(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<StatusCode> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let input: DraftRef = parse(&body.0)?;
    service::delete_draft(&state, caller.user_id, input.draft_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[utoipa::path(
    post,
    path = "/api/agent/export_folder_bundle",
    tag = "skill",
    summary = "导出文件夹 ZIP",
    description = "导出当前启用的发布版本，最多 99 个技能及 16 MiB。ZIP 附带 x-rx-sha256 响应头。",
    request_body = FolderRef,
    responses(
        (status = 200, description = "文件夹 ZIP", body = inline(SkillPackageBytes), content_type = "application/zip",
            headers(("x-rx-sha256" = String, description = "ZIP 文件的 SHA-256"))
        ),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 429, description = "技能包处理繁忙", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn export_folder_bundle(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Response> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    let input: FolderRef = parse(&body.0)?;
    bundle::export_bundle(&state, caller.user_id, input.folder_id).await
}

#[utoipa::path(
    post,
    path = "/api/agent/import_folder_bundle",
    tag = "skill",
    summary = "导入文件夹 ZIP",
    description = "请求体为 ZIP 原始字节。按技能报告成功或失败，返回 200 时仍须检查每项 error 和 published。",
    params(ImportBundleQuery),
    request_body(content = inline(SkillPackageBytes), content_type = "application/zip"),
    responses(
        (status = 200, description = "导入结果，逐项检查错误与发布状态", body = [ImportItem]),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者权限不足", body = ErrorBody),
        (status = 429, description = "技能包处理繁忙", body = ErrorBody),
        (status = 413, description = "ZIP 超过 16 MiB", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn import_folder_bundle(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Vec<ImportItem>>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let Query(input) = Query::<ImportBundleQuery>::try_from_uri(&uri)
        .map_err(|error| Error::bad(format!("参数无效: {error}")))?;
    let _permit = crate::modules::skill::handler::permit(&state)?;
    Ok(Json(
        bundle::import_bundle(
            &state,
            caller.user_id,
            input.folder_id,
            input.fallback_tags.as_deref(),
            Bytes::from(body.0),
        )
        .await?,
    ))
}

#[utoipa::path(
    post,
    path = "/api/agent/list_folders",
    tag = "skill",
    summary = "列出技能文件夹",
    description = "返回共享与项目文件夹。上传时用的 folder_id 从这里取。",
    request_body = super::schema::ListFolders,
    responses(
        (status = 200, description = "技能文件夹", body = FolderList),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 503, description = "服务端未配置签名者", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_folders(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<FolderList>> {
    authorize(&state, &headers, &uri, &body.0).await?;
    let folders = folder::list(&state.pool).await?;
    Ok(Json(FolderList { folders }))
}

#[utoipa::path(
    post,
    path = "/api/agent/create_folder",
    tag = "skill",
    summary = "独立创建项目文件夹",
    description = "无需上传技能。忽略名称首尾空白与大小写；同名已存在时返回原文件夹及 created=false。后续上传或移动使用返回的 folder.id。",
    request_body = CreateFolder,
    responses(
        (status = 200, description = "新建或已存在的项目文件夹", body = CreatedFolder),
        (status = 400, description = "参数无效或名称为共享文件夹保留名", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者没有写权限", body = ErrorBody),
        (status = 503, description = "签名或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn create_folder(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<CreatedFolder>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    if !caller.can_write {
        return Err(Error(StatusCode::FORBIDDEN, "签名者没有写权限".into()));
    }
    let input: CreateFolder = parse(&body.0)?;
    let (folder, created) = service::create_folder(&state, &input.name, &input.description, caller.user_id).await?;
    Ok(Json(CreatedFolder { folder, created }))
}

#[utoipa::path(
    post,
    path = "/api/agent/search_skills",
    tag = "skill",
    summary = "搜索已发布技能",
    description = "每个技能只返回当前默认发布版，按技能名排序，最多 100 条。",
    request_body = SearchSkills,
    responses(
        (status = 200, description = "当前默认发布版列表", body = SkillSearchResult),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 503, description = "服务端未配置签名者", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn search_skills(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<SkillSearchResult>> {
    authorize(&state, &headers, &uri, &body.0).await?;
    let input: SearchSkills = parse(&body.0)?;
    let tags = ranxin_skill::tags::validate(input.tags.as_deref().unwrap_or_default(), false)
        .map_err(Error::bad)?;
    let folder_id = input
        .folder_id
        .as_deref()
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|_| Error::bad("文件夹 ID 无效"))?;
    let releases = service::catalog(&state, input.query.as_deref(), &tags, folder_id).await?;
    Ok(Json(SkillSearchResult { skills: releases }))
}

#[utoipa::path(
    post,
    path = "/api/agent/resolve_skill",
    tag = "skill",
    summary = "解析技能发布版本",
    description = "只返回发布元数据，不读取技能包。省略版本取当前默认发布版。缓存命中按来源、技能名、版本和 SHA-256 判断。",
    request_body = SkillRef,
    responses(
        (status = 200, description = "已发布技能元数据", body = Release),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 404, description = "技能或版本不存在", body = ErrorBody),
        (status = 503, description = "签名者目录或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn resolve_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<Release>> {
    authorize(&state, &headers, &uri, &body.0).await?;
    let input: SkillRef = parse(&body.0)?;
    service::resolve(&state, &input.name, input.version.as_deref())
        .await
        .map(Json)
}

#[utoipa::path(
    post,
    path = "/api/agent/load_skill",
    tag = "skill",
    summary = "读取技能正文",
    description = "返回正文、资源文件名和包摘要。仅需版本和摘要时使用 resolve_skill；需要文件内容时按明确版本导出技能包。",
    request_body = SkillRef,
    responses(
        (status = 200, description = "技能正文与资源清单", body = LoadedSkill),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 404, description = "技能或版本不存在", body = ErrorBody),
        (status = 422, description = "技能包无法解析", body = ErrorBody),
        (status = 503, description = "服务端未配置签名者或处理繁忙", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn load_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<LoadedSkill>> {
    authorize(&state, &headers, &uri, &body.0).await?;
    let input: SkillRef = parse(&body.0)?;
    let release = service::resolve(&state, &input.name, input.version.as_deref()).await?;
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let bytes = storage::load(&state, release.file_id, &release.sha256).await?;
    let package = tokio::task::spawn_blocking(move || read_package(&bytes))
        .await
        .map_err(|_| Error::unavailable("技能包处理失败"))?
        .map_err(|error| Error(StatusCode::UNPROCESSABLE_ENTITY, error))?;
    let document = package
        .files
        .get("SKILL.md")
        .and_then(|bytes| std::str::from_utf8(bytes).ok())
        .ok_or_else(|| Error(StatusCode::UNPROCESSABLE_ENTITY, "无法读取 SKILL.md".into()))?;
    let resources = package
        .files
        .keys()
        .filter(|name| name.as_str() != "SKILL.md")
        .cloned()
        .collect::<Vec<_>>();
    Ok(Json(LoadedSkill {
        name: release.name,
        version: release.version,
        sha256: release.sha256,
        document: document.to_owned(),
        resources,
    }))
}

#[utoipa::path(
    post,
    path = "/api/agent/export_skill",
    tag = "skill",
    summary = "导出技能包",
    description = "直接返回 .skill 字节，响应头 x-rx-sha256 为摘要。结果必须落盘，不要按文本读取。",
    request_body = SkillRef,
    responses(
        (status = 200, description = ".skill 文件字节", body = inline(SkillPackageBytes), content_type = "application/octet-stream",
            headers(
                ("x-rx-sha256" = String, description = "包文件的 SHA-256"),
                ("Content-Disposition" = String, description = "包含技能名和发布版本的文件名")
            )
        ),
        (status = 400, description = "参数无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 404, description = "技能或版本不存在", body = ErrorBody),
        (status = 503, description = "服务端未配置签名者或处理繁忙", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn export_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Response> {
    authorize(&state, &headers, &uri, &body.0).await?;
    let input: SkillRef = parse(&body.0)?;
    let release = service::resolve(&state, &input.name, input.version.as_deref()).await?;
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let bytes = storage::load(&state, release.file_id, &release.sha256).await?;
    let mut response = Body::from(bytes).into_response();
    let out = response.headers_mut();
    out.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/octet-stream"),
    );
    out.insert(
        "x-rx-sha256",
        HeaderValue::from_str(&release.sha256).map_err(|_| Error::unavailable("摘要格式异常"))?,
    );
    out.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&format!(
            "attachment; filename=\"{}-{}.skill\"",
            release.name, release.version
        ))
        .map_err(|_| Error::unavailable("文件名格式异常"))?,
    );
    Ok(response)
}

#[utoipa::path(
    post,
    path = "/api/agent/check_skill",
    tag = "skill",
    summary = "按当前上传规范预检技能包",
    description = "复用上传时的包解析和规范化步骤。只校验包，不写入文件中心或数据库，不检查文件夹、标签或版本冲突。",
    request_body(content = inline(SkillPackageBytes), content_type = "application/octet-stream"),
    responses(
        (status = 200, description = "技能包通过当前上传规范", body = CheckedSkill),
        (status = 400, description = "技能包不符合规范，error 包含拒绝原因", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者没有写权限", body = ErrorBody),
        (status = 413, description = "请求体超过大小限制", body = ErrorBody),
        (status = 429, description = "技能包处理繁忙", body = ErrorBody),
        (status = 503, description = "签名或技能包处理不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn check_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<CheckedSkill>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    require_write(&caller)?;
    let _permit = crate::modules::skill::handler::permit(&state)?;
    let (info, file_count, _, sha256) = service::inspect_upload(Bytes::from(body.0)).await?;
    Ok(Json(CheckedSkill {
        rules_version: ranxin_skill::package::UPLOAD_RULES_VERSION,
        name: info.name,
        description: info.description,
        file_count,
        sha256,
    }))
}

#[utoipa::path(
    post,
    path = "/api/agent/upload_skill",
    tag = "skill",
    summary = "上传技能包",
    description = "请求体是 .skill 文件原始字节，元数据在查询参数。签名串含完整查询串，\
                   任何一项被改动都会验签失败。需要签名者具备写权限。",
    params(UploadSkillQuery),
    request_body(
        content = inline(SkillPackageBytes),
        content_type = "application/octet-stream",
        description = "`.skill` 包的原始字节"
    ),
    responses(
        (status = 200, description = "上传结果。published 为 true 时已自动发布，否则为草稿", body = Uploaded),
        (status = 400, description = "查询参数或技能包无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者没有写权限", body = ErrorBody),
        (status = 409, description = "版本冲突或技能状态冲突", body = ErrorBody),
        (status = 503, description = "服务端未配置签名者或处理繁忙", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn upload_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    ApiQuery(query): ApiQuery<UploadSkillQuery>,
    body: RawBody,
) -> Result<Json<Uploaded>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    if !caller.can_write {
        return Err(Error(StatusCode::FORBIDDEN, "该签名者没有上传权限".into()));
    }
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let version = query.version.trim().to_owned();
    if version.is_empty() {
        return Err(Error::bad("version 不能为空"));
    }
    let tags = query
        .tags
        .split(',')
        .filter(|item| !item.is_empty())
        .map(str::to_owned)
        .collect::<Vec<_>>();
    let tags = ranxin_skill::tags::validate(&tags, true).map_err(Error::bad)?;
    let destination = ranxin_skill::folders::Destination {
        folder_id: query.folder_id,
        create_folder: query
            .create_folder
            .as_deref()
            .map(decode_folder)
            .transpose()?,
        folder_description: query.folder_description.as_deref().map(decode_folder).transpose()?,
    };
    let target = destination.validate().map_err(Error::bad)?;
    let uploaded = service::upload(
        &state,
        caller.user_id,
        version,
        tags,
        target,
        Bytes::from(body.0),
    )
    .await?;
    Ok(Json(uploaded))
}


#[utoipa::path(
    post,
    path = "/api/agent/move_skill",
    tag = "skill",
    summary = "移动技能到目标文件夹",
    description = "移动整个技能的归属，包括草稿和所有已发布版本。目标必须是已有文件夹。重复移动到当前文件夹返回 moved=false。",
    request_body = MoveSkill,
    responses(
        (status = 200, description = "移动结果", body = MovedSkill),
        (status = 400, description = "技能名或文件夹 UUID 无效", body = ErrorBody),
        (status = 401, description = "签名缺失、无效或过期", body = ErrorBody),
        (status = 403, description = "签名者没有写权限", body = ErrorBody),
        (status = 404, description = "技能或目标文件夹不存在", body = ErrorBody),
        (status = 409, description = "技能已归档或原文件夹已变更", body = ErrorBody),
        (status = 503, description = "签名者目录或数据库不可用", body = ErrorBody),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn move_skill(
    State(state): State<AppState>,
    uri: Uri,
    headers: HeaderMap,
    body: RawBody,
) -> Result<Json<MovedSkill>> {
    let caller = authorize(&state, &headers, &uri, &body.0).await?;
    if !caller.can_write {
        return Err(Error(StatusCode::FORBIDDEN, "该签名者没有移动权限".into()));
    }
    let input: MoveSkill = parse(&body.0)?;
    let folder_id =
        Uuid::parse_str(&input.folder_id).map_err(|_| Error::bad("目标文件夹 UUID 无效"))?;
    let from_folder_id = input
        .from_folder_id
        .as_deref()
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|_| Error::bad("原文件夹 UUID 无效"))?;
    let moved = service::move_skill(
        &state,
        caller.user_id,
        &input.name,
        folder_id,
        from_folder_id,
    )
    .await?;
    Ok(Json(MovedSkill {
        name: input.name,
        folder_id,
        moved,
    }))
}
