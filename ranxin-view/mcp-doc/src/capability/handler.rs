use std::sync::Arc;

use axum::{
    body::Bytes,
    extract::{MatchedPath, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::de::DeserializeOwned;
use serde_json::{json, Map, Value};

use super::schema::*;
use super::sign::Verifier;
use crate::client::BackendClient;
use crate::error::{Error, Result};

#[derive(Clone)]
pub struct CapabilityState {
    pub verifier: Option<Arc<Verifier>>,
    pub client: BackendClient,
    pub http: reqwest::Client,
}

// ─── 验签与分发 ───────────────────────────────────────────────────────────

/// 读原始请求体、验签、再反序列化。签名覆盖的是字节，不能先解析再校验。
async fn authorize<T: DeserializeOwned>(
    state: &CapabilityState,
    headers: &HeaderMap,
    path: &str,
    body: &[u8],
    write: bool,
) -> Result<T> {
    let principal = header(headers, "x-rx-principal")?;
    let canon = header(headers, "x-rx-canon")?;
    let signature = header(headers, "x-rx-sig")?;
    let verifier = state
        .verifier
        .clone()
        .ok_or_else(|| Error::unavailable("服务端未配置签名者"))?;
    let caller = verifier.verify(&principal, "POST", path, body, &canon, &signature)?;
    if write && !caller.can_write {
        return Err(Error::write_required());
    }
    tracing::info!(
        principal = %caller.name,
        user_id = caller.user_id,
        capability = %path,
        "agent call"
    );
    let http = state.http.clone();
    let who = caller.name.clone();
    tokio::spawn(async move { verifier.touch(&http, &who).await });

    let raw: &[u8] = if body.is_empty() { b"{}" } else { body };
    serde_json::from_slice(raw).map_err(|error| Error::bad(format!("参数无效: {error}")))
}

fn header(headers: &HeaderMap, name: &str) -> Result<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| Error(StatusCode::UNAUTHORIZED, format!("缺少请求头 {name}")))
}

fn downstream(message: String) -> Error {
    Error(StatusCode::BAD_GATEWAY, message)
}

fn slug(input: &str) -> Result<&str> {
    if !valid_slug(input) {
        return Err(Error::bad("slug 含非法字符"));
    }
    Ok(input)
}

// ─── 文档能力 ─────────────────────────────────────────────────────────────

#[utoipa::path(
    post,
    path = "/api/agent/create_document",
    tag = "doc",
    summary = "创建博客文档",
    description = "slug 由后端按分类与标题生成。分类必须从预设值中选择。",
    request_body = CreateDocument,
    responses(
        (status = 200, description = "创建结果，含 slug、分类、状态与版本号"),
        (status = 400, description = "参数无效"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn create_document(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: CreateDocument = authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let mut payload = json!({
        "title": input.title,
        "category": input.category,
        "content": input.content,
        "status": input.status.unwrap_or_else(|| "draft".to_string()),
        "tags": input.tags.unwrap_or_default(),
    });
    if let Some(summary) = input.summary.filter(|value| !value.trim().is_empty()) {
        payload["summary"] = Value::String(summary);
    }
    state
        .client
        .post("/api/docs", payload)
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/list_documents",
    tag = "doc",
    summary = "列出文档摘要",
    description = "不含正文。可按分类、状态过滤，或按关键词搜索。",
    request_body = ListDocuments,
    responses(
        (status = 200, description = "文档摘要数组"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_documents(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: ListDocuments = authorize(&state, &headers, matched.as_str(), &body, false).await?;
    let mut query = Vec::new();
    if let Some(value) = input.category.filter(|v| !v.is_empty()) {
        query.push(("category".to_string(), value));
    }
    if let Some(value) = input.status.filter(|v| !v.is_empty()) {
        query.push(("status".to_string(), value));
    }
    if let Some(value) = input.q.filter(|v| !v.is_empty()) {
        query.push(("q".to_string(), value));
    }
    state
        .client
        .get("/api/docs", query)
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/search_documents",
    tag = "doc",
    summary = "按关键词搜索文档",
    request_body = SearchDocuments,
    responses(
        (status = 200, description = "匹配的文档摘要数组"),
        (status = 400, description = "参数无效"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn search_documents(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: SearchDocuments =
        authorize(&state, &headers, matched.as_str(), &body, false).await?;
    state
        .client
        .get("/api/docs", vec![("q".to_string(), input.query)])
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/read_document",
    tag = "doc",
    summary = "读取文档完整正文",
    request_body = ReadDocument,
    responses(
        (status = 200, description = "文档对象，含 content"),
        (status = 400, description = "slug 非法"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 404, description = "文档不存在"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn read_document(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: ReadDocument = authorize(&state, &headers, matched.as_str(), &body, false).await?;
    let slug = slug(&input.slug)?;
    state
        .client
        .get(&format!("/api/docs/{slug}"), vec![])
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/update_document",
    tag = "doc",
    summary = "更新文档指定字段",
    description = "未传的字段保持不变，后端保存旧版本快照并让版本自增。",
    request_body = UpdateDocument,
    responses(
        (status = 200, description = "更新后的文档，含新版本号"),
        (status = 400, description = "未提供任何可更新字段"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn update_document(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: UpdateDocument = authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let slug = slug(&input.slug)?;
    let mut payload = Map::new();
    for (key, value) in [
        ("content", input.content),
        ("title", input.title),
        ("status", input.status),
        ("summary", input.summary),
    ] {
        if let Some(value) = value.filter(|v| !v.is_empty()) {
            payload.insert(key.to_string(), Value::String(value));
        }
    }
    if let Some(tags) = input.tags {
        payload.insert("tags".to_string(), json!(tags));
    }
    if payload.is_empty() {
        return Err(Error::bad(
            "未提供任何要更新的字段：content / title / tags / status / summary",
        ));
    }
    state
        .client
        .put(&format!("/api/docs/{slug}"), Value::Object(payload))
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/delete_document",
    tag = "doc",
    summary = "软删除文档",
    description = "进入回收站，可用 restore_document 还原。",
    request_body = DeleteDocument,
    responses(
        (status = 200, description = "删除结果"),
        (status = 400, description = "slug 非法"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn delete_document(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: DeleteDocument = authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let slug = slug(&input.slug)?;
    state
        .client
        .delete(&format!("/api/docs/{slug}"), vec![])
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/restore_document",
    tag = "doc",
    summary = "从回收站还原文档",
    request_body = RestoreDocument,
    responses(
        (status = 200, description = "还原后的文档"),
        (status = 400, description = "slug 非法"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn restore_document(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: RestoreDocument = authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let slug = slug(&input.slug)?;
    state
        .client
        .put(&format!("/api/docs/{slug}/restore"), Value::Null)
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/rollback_document",
    tag = "doc",
    summary = "回滚文档到指定历史版本",
    request_body = RollbackDocument,
    responses(
        (status = 200, description = "回滚后的文档"),
        (status = 400, description = "参数无效"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn rollback_document(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: RollbackDocument =
        authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let slug = slug(&input.slug)?;
    state
        .client
        .post(
            &format!("/api/docs/{slug}/rollback"),
            json!({ "target_version": input.target_version }),
        )
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/list_document_versions",
    tag = "doc",
    summary = "列出文档历史版本",
    description = "不含正文。",
    request_body = ListDocumentVersions,
    responses(
        (status = 200, description = "版本数组"),
        (status = 400, description = "slug 非法"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_document_versions(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: ListDocumentVersions =
        authorize(&state, &headers, matched.as_str(), &body, false).await?;
    let slug = slug(&input.slug)?;
    state
        .client
        .get(&format!("/api/docs/{slug}/versions"), vec![])
        .await
        .map(Json)
        .map_err(downstream)
}

// ─── 照片日记能力 ─────────────────────────────────────────────────────────

#[utoipa::path(
    post,
    path = "/api/agent/create_photo_upload",
    tag = "photo",
    summary = "颁发 COS 预签名上传 URL",
    description = "两步直传第一步。拿到 URL 后由客户端 PUT 图片，再调 register_photo_diary。",
    request_body = CreatePhotoUpload,
    responses(
        (status = 200, description = "upload_url、cos_key 与有效期"),
        (status = 400, description = "文件名或内容类型不合法"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn create_photo_upload(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: CreatePhotoUpload =
        authorize(&state, &headers, matched.as_str(), &body, true).await?;
    state
        .client
        .post(
            "/api/photos/upload-url",
            json!({ "filename": input.filename, "content_type": input.content_type }),
        )
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/register_photo_diary",
    tag = "photo",
    summary = "注册已直传的图片为照片日记",
    description = "cos_key 必须原样回传，后端以 HEAD 校验对象真实存在。",
    request_body = RegisterPhotoDiary,
    responses(
        (status = 200, description = "照片日记对象"),
        (status = 400, description = "参数无效"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn register_photo_diary(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: RegisterPhotoDiary =
        authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let mut payload = json!({
        "cos_key": input.cos_key.trim(),
        "filename": input.filename,
    });
    for (key, value) in [
        ("title", input.title),
        ("description", input.description),
        ("diary_date", input.diary_date),
    ] {
        if let Some(value) = value.filter(|v| !v.trim().is_empty()) {
            payload[key] = Value::String(value.trim().to_string());
        }
    }
    for (key, value) in [("width", input.width), ("height", input.height)] {
        if let Some(value) = value.filter(|v| *v > 0) {
            payload[key] = Value::from(value);
        }
    }
    state
        .client
        .post("/api/photos", payload)
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/list_photo_diaries",
    tag = "photo",
    summary = "列出照片日记",
    description = "默认只返回已上架记录。",
    request_body = ListPhotoDiaries,
    responses(
        (status = 200, description = "照片日记数组"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn list_photo_diaries(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: ListPhotoDiaries =
        authorize(&state, &headers, matched.as_str(), &body, false).await?;
    let path = if input.include_hidden.unwrap_or(false) {
        "/api/photos?all=true"
    } else {
        "/api/photos"
    };
    state
        .client
        .get(path, vec![])
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/update_photo_diary",
    tag = "photo",
    summary = "更新照片日记",
    request_body = UpdatePhotoDiary,
    responses(
        (status = 200, description = "更新后的记录"),
        (status = 400, description = "未提供任何可更新字段"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn update_photo_diary(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: UpdatePhotoDiary =
        authorize(&state, &headers, matched.as_str(), &body, true).await?;
    let mut payload = Map::new();
    for (key, value) in [
        ("title", input.title),
        ("description", input.description),
        ("diary_date", input.diary_date),
        ("status", input.status),
    ] {
        if let Some(value) = value.filter(|v| !v.is_empty()) {
            payload.insert(key.to_string(), Value::String(value));
        }
    }
    if let Some(value) = input.sort_order {
        payload.insert("sort_order".to_string(), Value::from(value));
    }
    if payload.is_empty() {
        return Err(Error::bad(
            "未提供任何要更新的字段：title / description / diary_date / sort_order / status",
        ));
    }
    state
        .client
        .put(&format!("/api/photos/{}", input.id), Value::Object(payload))
        .await
        .map(Json)
        .map_err(downstream)
}

#[utoipa::path(
    post,
    path = "/api/agent/delete_photo_diary",
    tag = "photo",
    summary = "软删除照片日记",
    description = "COS 中的图片对象会保留。",
    request_body = DeletePhotoDiary,
    responses(
        (status = 200, description = "删除结果"),
        (status = 401, description = "签名缺失、无效或过期"),
        (status = 403, description = "签名者没有写权限"),
        (status = 502, description = "后端拒绝或不可达"),
    ),
    security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
)]
pub async fn delete_photo_diary(
    State(state): State<CapabilityState>,
    matched: MatchedPath,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<Value>> {
    let input: DeletePhotoDiary =
        authorize(&state, &headers, matched.as_str(), &body, true).await?;
    state
        .client
        .delete(&format!("/api/photos/{}", input.id), vec![])
        .await
        .map(Json)
        .map_err(downstream)
}
