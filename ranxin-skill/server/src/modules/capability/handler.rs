use crate::{
    error::{Error, Result},
    modules::skill::{folder, service, storage},
    state::AppState,
};
use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode, Uri},
    response::{IntoResponse, Response},
    Json,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use ranxin_skill::package::read_package;
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use uuid::Uuid;

const CAPABILITIES: [(&str, &str); 5] = [
    ("list_folders", "查询共享及项目技能文件夹"),
    ("search_skills", "按关键词、文件夹和标签搜索已发布技能"),
    ("load_skill", "读取已发布技能的 SKILL.md 与资源清单"),
    (
        "export_skill",
        "导出已发布版本，直接返回 .skill 字节；响应头 x-rx-sha256 为摘要",
    ),
    (
        "upload_skill",
        "上传预先打好的 .skill 草稿；查询参数 version、tags、folder_id 或 create_folder",
    ),
];

const SKILL_TEMPLATE: &str = include_str!("skill_template.md");
const CALL_SCRIPT: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../scripts/capability-call.sh"
));

pub async fn index() -> Json<Value> {
    Json(json!({
        "version": "v1",
        "skill": "/api/capability/skill",
        "capabilities": CAPABILITIES
            .iter()
            .map(|(name, description)| json!({
                "name": name,
                "description": description,
                "method": "POST",
                "path": format!("/api/capability/{name}"),
                "headers": ["x-rx-principal", "x-rx-canon", "x-rx-sig"],
            }))
            .collect::<Vec<_>>(),
    }))
}

/// 下发「本体技能」：一份不依赖 MCP 的 SKILL.md。
///
/// 域名、命名空间与能力清单按当前部署注入，避免文档里写死的值与实际环境不一致。
pub async fn skill(State(state): State<AppState>, headers: HeaderMap) -> Response {
    let namespace = state
        .capability
        .as_deref()
        .map(|verifier| verifier.namespace().to_owned())
        .or_else(|| {
            std::env::var("CAPABILITY_NAMESPACE")
                .ok()
                .filter(|value| !value.trim().is_empty())
        })
        .unwrap_or_else(|| "ranxin-skill".into());
    let capabilities = CAPABILITIES
        .iter()
        .map(|(name, description)| format!("- `{name}` — {description}"))
        .collect::<Vec<_>>()
        .join("\n");
    let document = SKILL_TEMPLATE
        .replace("{{CAPABILITIES}}", &capabilities)
        .replace("{{NAMESPACE}}", &namespace)
        .replace("{{BASE_URL}}", &base_url(&headers));
    let mut response = document.into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/markdown; charset=utf-8"),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("inline; filename=\"SKILL.md\""),
    );
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    response
}

/// 本体技能附带的调用脚本，与仓库里的 `scripts/capability-call.sh` 同源。
pub async fn skill_script() -> Response {
    let mut response = Body::from(CALL_SCRIPT).into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("text/x-shellscript; charset=utf-8"),
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_static("attachment; filename=\"capability-call.sh\""),
    );
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    response
}

/// 从请求推断对外的服务地址。只接受常规主机名字符，避免把异常 Host 写进文档。
fn base_url(headers: &HeaderMap) -> String {
    let host = headers
        .get(header::HOST)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| {
            !value.is_empty()
                && value.len() <= 128
                && value
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b".-[]:".contains(&byte))
        })
        .unwrap_or("skill.ranxin.cc");
    let forwarded = headers
        .get("x-forwarded-proto")
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| *value == "http" || *value == "https");
    let scheme = forwarded.unwrap_or_else(|| {
        if host.starts_with("localhost")
            || host.starts_with("127.0.0.1")
            || host.starts_with("[::1]")
        {
            "http"
        } else {
            "https"
        }
    });
    format!("{scheme}://{host}")
}

pub async fn call(
    State(state): State<AppState>,
    uri: Uri,
    Path(name): Path<String>,
    method: Method,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
    body: axum::body::Bytes,
) -> Result<Response> {
    if !CAPABILITIES
        .iter()
        .any(|(capability, _)| *capability == name)
    {
        return Err(Error::missing());
    }
    let verifier = state
        .capability
        .as_deref()
        .ok_or_else(|| Error(StatusCode::SERVICE_UNAVAILABLE, "能力签名未配置".into()))?;
    let principal = header(&headers, "x-rx-principal")?;
    let canon = header(&headers, "x-rx-canon")?;
    let signature = header(&headers, "x-rx-sig")?;
    let target = uri
        .path_and_query()
        .map(|value| value.as_str())
        .unwrap_or_else(|| uri.path());
    let caller = verifier.verify(principal, method.as_str(), target, &body, canon, signature)?;
    if let Some(verifier) = state.capability.clone() {
        let http = state.http.clone();
        let principal = caller.name.clone();
        tokio::spawn(async move {
            verifier.touch(&http, &principal).await;
        });
    }
    tracing::info!(
        principal = %caller.name,
        user_id = caller.user_id,
        capability = %name,
        "capability call accepted"
    );
    match name.as_str() {
        "list_folders" => {
            let folders = folder::list(&state.pool).await?;
            Ok(Json(json!({ "folders": folders })).into_response())
        }
        "search_skills" => search(&state, &body).await,
        "load_skill" => load(&state, &body).await,
        "export_skill" => export(&state, &body).await,
        "upload_skill" => {
            if !caller.can_write {
                return Err(Error(StatusCode::FORBIDDEN, "该签名者没有上传权限".into()));
            }
            upload(&state, &query, body, caller.user_id).await
        }
        _ => Err(Error::missing()),
    }
}

fn header<'a>(headers: &'a HeaderMap, name: &str) -> Result<&'a str> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| Error(StatusCode::UNAUTHORIZED, "缺少签名请求头".into()))
}

#[derive(Deserialize)]
struct Search {
    query: Option<String>,
    folder_id: Option<String>,
    tags: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct Load {
    name: String,
    version: Option<String>,
}

async fn search(state: &AppState, body: &[u8]) -> Result<Response> {
    let input: Search = serde_json::from_slice(body).map_err(|_| Error::bad("请求体格式无效"))?;
    let tags = ranxin_skill::tags::validate(input.tags.as_deref().unwrap_or_default(), false)
        .map_err(Error::bad)?;
    let folder_id = input
        .folder_id
        .as_deref()
        .map(Uuid::parse_str)
        .transpose()
        .map_err(|_| Error::bad("文件夹 ID 无效"))?;
    let releases = service::catalog(state, input.query.as_deref(), &tags, folder_id).await?;
    Ok(Json(json!({ "skills": releases })).into_response())
}

async fn load(state: &AppState, body: &[u8]) -> Result<Response> {
    let input: Load = serde_json::from_slice(body).map_err(|_| Error::bad("请求体格式无效"))?;
    let release = service::resolve(state, &input.name, input.version.as_deref()).await?;
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let bytes = storage::load(state, release.file_id, &release.sha256).await?;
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
    Ok(Json(json!({
        "name": release.name,
        "version": release.version,
        "sha256": release.sha256,
        "document": document,
        "resources": resources,
    }))
    .into_response())
}

async fn export(state: &AppState, body: &[u8]) -> Result<Response> {
    let input: Load = serde_json::from_slice(body).map_err(|_| Error::bad("请求体格式无效"))?;
    let release = service::resolve(state, &input.name, input.version.as_deref()).await?;
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let bytes = storage::load(state, release.file_id, &release.sha256).await?;
    let mut response = Body::from(bytes).into_response();
    let headers = response.headers_mut();
    headers.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/octet-stream"),
    );
    headers.insert(
        "x-rx-sha256",
        HeaderValue::from_str(&release.sha256).map_err(|_| Error::unavailable("摘要格式异常"))?,
    );
    headers.insert(
        header::CONTENT_DISPOSITION,
        HeaderValue::from_str(&format!(
            "attachment; filename=\"{}-{}.skill\"",
            release.name, release.version
        ))
        .map_err(|_| Error::unavailable("文件名格式异常"))?,
    );
    Ok(response)
}

async fn upload(
    state: &AppState,
    query: &HashMap<String, String>,
    body: axum::body::Bytes,
    actor: i32,
) -> Result<Response> {
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let version = query
        .get("version")
        .ok_or_else(|| Error::bad("缺少 version 查询参数"))?
        .clone();
    let tags = query
        .get("tags")
        .map(|value| {
            value
                .split(',')
                .filter(|item| !item.is_empty())
                .map(str::to_owned)
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let tags = ranxin_skill::tags::validate(&tags, true).map_err(Error::bad)?;
    let destination = ranxin_skill::folders::Destination {
        folder_id: query.get("folder_id").cloned(),
        create_folder: query
            .get("create_folder")
            .map(|value| decode_folder(value))
            .transpose()?,
    };
    let target = destination.validate().map_err(Error::bad)?;
    let uploaded = service::upload(state, actor, version, tags, target, body).await?;
    Ok(Json(json!(uploaded)).into_response())
}

/// 项目名可能含非 ASCII 字符，用 base64url 放在查询参数里，保证签名串是 ASCII。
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
