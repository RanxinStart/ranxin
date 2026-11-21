use axum::{
    body::to_bytes,
    extract::{Path, Query, Request, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, put},
    Json, Router,
};
use ranxin_skill::package::{valid_filename, valid_name, valid_version, MAX_PACKAGE};
use serde::Deserialize;
use serde_json::{json, Value};

use super::{authorize, credential, RESOURCE};
use crate::{
    error::{Error, Result},
    modules::skill::{handler, service, storage},
    state::AppState,
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route(
            "/api/skill-transfers/drafts/{version}/{filename}",
            put(upload),
        )
        .route(
            "/api/skill-transfers/releases/{name}/{version}",
            get(export),
        )
}

#[derive(Deserialize)]
struct Caller {
    active: bool,
    role: String,
    user_id: Option<i32>,
    resource: String,
}

async fn verify(
    state: &AppState,
    request: &axum::http::request::Parts,
    tool: &str,
) -> Result<Caller> {
    let credential = credential(&request.headers)
        .ok_or_else(|| Error(StatusCode::UNAUTHORIZED, "缺少传输凭证".into()))?;
    let token = if credential["kind"] == "delegation" {
        credential["value"]
            .as_str()
            .ok_or_else(|| Error::bad("无效的凭证"))?
            .to_string()
    } else {
        let auth = authorize(state, &credential, "tools/call", tool)
            .await
            .map_err(|status| Error(status, "传输权限校验失败".into()))?;
        if !auth.active
            || !auth
                .allowed_tools
                .is_some_and(|tools| tools.iter().any(|name| name == tool))
        {
            return Err(Error(StatusCode::FORBIDDEN, "无传输权限".into()));
        }
        auth.backend_token
            .ok_or_else(|| Error::unavailable("无法签发传输凭证"))?
    };
    let url = format!(
        "{}/api/mcp/backend/verify",
        state.config.control_url.trim_end_matches('/')
    );
    let response = state.http.post(url).timeout(std::time::Duration::from_secs(8)).json(&json!({
        "token": token, "backend": "skill", "method": request.method.as_str(), "path": request.uri.path(),
    })).send().await.map_err(|_| Error::unavailable("鉴权服务不可用"))?;
    match response.status() {
        StatusCode::OK => {}
        status @ (StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) => {
            return Err(Error(status, "传输凭证已失效或权限不足".into()))
        }
        _ => return Err(Error::unavailable("鉴权服务不可用")),
    }
    let caller: Caller = response
        .json()
        .await
        .map_err(|_| Error::unavailable("鉴权服务响应无效"))?;
    if !caller.active || caller.resource != RESOURCE {
        return Err(Error(StatusCode::FORBIDDEN, "无传输权限".into()));
    }
    Ok(caller)
}

pub fn editor_id(role: &str, actor: Option<i32>) -> Option<i32> {
    matches!(role, "admin" | "super_admin")
        .then_some(actor)
        .flatten()
        .filter(|actor| *actor > 0)
}

#[derive(Deserialize)]
struct UploadQuery {
    tags: Option<String>,
    #[serde(flatten)]
    destination: ranxin_skill::folders::Destination,
}

async fn upload(
    State(state): State<AppState>,
    Path((version, filename)): Path<(String, String)>,
    Query(query): Query<UploadQuery>,
    request: Request,
) -> Result<Json<Value>> {
    if !valid_version(&version) || !valid_filename(&filename) {
        return Err(Error::bad("需要已打包的 .skill 文件，版本格式为 1.2.3"));
    }
    if request
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        != Some("application/octet-stream")
    {
        return Err(Error(
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            "只接收 .skill 文件原始字节".into(),
        ));
    }
    let tags = ranxin_skill::tags::parse(query.tags.as_deref(), true).map_err(Error::bad)?;
    let destination = query.destination.validate().map_err(Error::bad)?;
    let (parts, body) = request.into_parts();
    let caller = verify(&state, &parts, "upload_skill").await?;
    let actor = editor_id(&caller.role, caller.user_id)
        .ok_or_else(|| Error(StatusCode::FORBIDDEN, "上传需要绑定管理员账号".into()))?;
    let _permit = handler::permit(&state)?;
    let bytes = to_bytes(body, MAX_PACKAGE)
        .await
        .map_err(|_| Error(StatusCode::PAYLOAD_TOO_LARGE, "技能包最大 16 MiB".into()))?;
    Ok(Json(json!(
        service::upload(&state, actor, version, tags, destination, bytes).await?
    )))
}

async fn export(
    State(state): State<AppState>,
    Path((name, version)): Path<(String, String)>,
    request: Request,
) -> Result<Response> {
    if !valid_name(&name) || !valid_version(&version) {
        return Err(Error::bad("技能名称或版本无效"));
    }
    let (parts, _) = request.into_parts();
    let caller = verify(&state, &parts, "export_skill").await?;
    let permit = handler::permit(&state)?;
    let release = service::resolve(&state, &name, Some(&version)).await?;
    let bytes = if let Some(actor) = caller.user_id {
        service::download(
            &state,
            actor,
            release.file_id,
            &release.sha256,
            &format!("{name}/{version}"),
        )
        .await?
    } else {
        storage::load(&state, release.file_id, &release.sha256).await?
    };
    Ok(handler::attachment(name, version, bytes, permit).into_response())
}
