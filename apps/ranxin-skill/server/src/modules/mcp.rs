use axum::{
    body::{to_bytes, Body},
    extract::{Request, State},
    http::{header, StatusCode},
    response::{IntoResponse, Response},
    routing::{any, get},
    Json, Router,
};
use ranxin_skill::package::read_package;
use rmcp::{
    handler::server::{tool::ToolRouter, wrapper::Parameters},
    model::{Implementation, ServerCapabilities, ServerInfo},
    schemars::{self, JsonSchema},
    tool, tool_handler, tool_router,
    transport::streamable_http_server::{
        session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
    },
    ServerHandler,
};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::Arc;
use tower::ServiceExt;

use super::skill::{service, storage};
use crate::state::AppState;

const ORIGIN: &str = "https://skill.ranxin.cc";
const RESOURCE: &str = "https://skill.ranxin.cc/mcp";
const METADATA: &str = "https://skill.ranxin.cc/.well-known/oauth-protected-resource/mcp";
mod transfer;

const TOOLS: [&str; 5] = [
    "list_skill_folders",
    "search_skills",
    "load_skill",
    "upload_skill",
    "export_skill",
];

pub fn routes() -> Router<AppState> {
    Router::new()
        .merge(transfer::routes())
        .route("/mcp", any(handle))
        .route("/mcp/", any(handle))
        .route("/.well-known/oauth-protected-resource", get(metadata))
        .route("/.well-known/oauth-protected-resource/mcp", get(metadata))
        .route("/.well-known/oauth-protected-resource/mcp/", get(metadata))
}

async fn metadata(State(state): State<AppState>) -> Json<Value> {
    Json(json!({
        "resource": RESOURCE,
        "authorization_servers": [state.config.oauth_issuer],
        "scopes_supported": ["skill:read", "skill:write"],
        "bearer_methods_supported": ["header"]
    }))
}

fn denied(status: StatusCode) -> Response {
    let mut response = status.into_response();
    if matches!(status, StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN) {
        response.headers_mut().insert(
            header::WWW_AUTHENTICATE,
            format!("Bearer resource_metadata=\"{METADATA}\"")
                .parse()
                .unwrap(),
        );
    }
    response
}

fn credential(headers: &axum::http::HeaderMap) -> Option<Value> {
    if let Some(value) = headers.get(header::AUTHORIZATION) {
        let (scheme, token) = value.to_str().ok()?.split_once(' ')?;
        if !scheme.eq_ignore_ascii_case("Bearer") || token.is_empty() {
            return None;
        }
        let kind = if token.starts_with("rxo_") {
            "oauth"
        } else if token.starts_with("mcpd_") {
            "delegation"
        } else {
            "api_key"
        };
        Some(json!({"kind":kind,"value":token}))
    } else {
        let token = headers.get("x-api-key")?.to_str().ok()?;
        (!token.is_empty()).then(|| json!({"kind":"api_key","value":token}))
    }
}

#[derive(Deserialize)]
struct Authorization {
    active: bool,
    allowed_tools: Option<Vec<String>>,
    backend_token: Option<String>,
    role: Option<String>,
    user_id: Option<i32>,
}

async fn authorize(
    state: &AppState,
    credential: &Value,
    method: &str,
    tool: &str,
) -> Result<Authorization, StatusCode> {
    let url = format!(
        "{}/api/mcp/authorize",
        state.config.control_url.trim_end_matches('/')
    );
    let Ok(response) = state.http.post(url).timeout(std::time::Duration::from_secs(8))
        .json(&json!({"credential": credential, "resource": RESOURCE, "target": "", "method": method, "tool": tool}))
        .send().await else {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    };
    match response.status() {
        StatusCode::OK => {}
        StatusCode::UNAUTHORIZED => return Err(StatusCode::UNAUTHORIZED),
        StatusCode::FORBIDDEN => return Err(StatusCode::FORBIDDEN),
        _ => return Err(StatusCode::SERVICE_UNAVAILABLE),
    }
    response
        .json()
        .await
        .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)
}
async fn handle(State(state): State<AppState>, req: Request) -> Response {
    if req
        .headers()
        .get(header::HOST)
        .and_then(|host| host.to_str().ok())
        != Some("skill.ranxin.cc")
    {
        return denied(StatusCode::MISDIRECTED_REQUEST);
    }
    if req
        .headers()
        .get(header::ORIGIN)
        .is_some_and(|origin| origin != ORIGIN)
    {
        return denied(StatusCode::FORBIDDEN);
    }
    let Some(credential) = credential(req.headers()) else {
        return denied(StatusCode::UNAUTHORIZED);
    };
    let (parts, body) = req.into_parts();
    let Ok(bytes) = to_bytes(body, 64 * 1024).await else {
        return denied(StatusCode::PAYLOAD_TOO_LARGE);
    };
    let rpc: Value = if bytes.is_empty() && parts.method != axum::http::Method::POST {
        json!({"method": "transport"})
    } else {
        let Ok(rpc) = serde_json::from_slice(&bytes) else {
            return denied(StatusCode::BAD_REQUEST);
        };
        rpc
    };
    let Some(method) = rpc["method"].as_str() else {
        return denied(StatusCode::BAD_REQUEST);
    };
    let tool = rpc["params"]["name"].as_str().unwrap_or_default();
    if method == "tools/call" && !TOOLS.contains(&tool) {
        return denied(StatusCode::FORBIDDEN);
    }
    let authorization = match authorize(&state, &credential, method, tool).await {
        Ok(authorization) => authorization,
        Err(status) => return denied(status),
    };
    if !authorization.active {
        return denied(StatusCode::UNAUTHORIZED);
    }
    // Control uses a null tool list for catalog-only delegation. Such a
    // delegation cannot call tools; Control rejects it for tools/call.
    let allowed = authorization.allowed_tools;
    let catalog_listing =
        method == "tools/list" && credential["kind"] == "delegation" && allowed.is_none();
    if method == "tools/call"
        && !allowed
            .as_ref()
            .is_some_and(|tools| tools.iter().any(|name| name == tool))
    {
        return denied(StatusCode::FORBIDDEN);
    }
    let mut tool_router = ranxin_skill::tags::describe_tools(SkillTools::tool_router());
    if let Some(allowed) = allowed {
        for tool in TOOLS {
            if !allowed.iter().any(|name| name == tool) {
                tool_router.remove_route(tool);
            }
        }
    }
    let actor = transfer::editor_id(
        authorization.role.as_deref().unwrap_or_default(),
        authorization.user_id,
    );
    if actor.is_none() && !catalog_listing {
        tool_router.remove_route("upload_skill");
        if method == "tools/call" && tool == "upload_skill" {
            return denied(StatusCode::FORBIDDEN);
        }
    }
    let tools = SkillTools {
        state,
        tool_router,
        transfer_token: authorization.backend_token,
    };
    let config = StreamableHttpServerConfig::default()
        .with_allowed_hosts(["skill.ranxin.cc"])
        .with_allowed_origins([ORIGIN])
        .with_stateful_mode(false)
        .with_json_response(true);
    let mut response = StreamableHttpService::new(
        move || Ok(tools.clone()),
        Arc::new(LocalSessionManager::default()),
        config,
    )
    .oneshot(Request::from_parts(parts, Body::from(bytes)))
    .await
    .unwrap_or_else(|never| match never {})
    .map(Body::new);
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, "private, no-store".parse().unwrap());
    response
}

#[derive(Deserialize, JsonSchema)]
#[schemars(crate = "schemars")]
struct Search {
    query: Option<String>,
    folder_id: Option<String>,
    tags: Option<Vec<String>>,
}

#[derive(Deserialize, JsonSchema)]
#[schemars(crate = "schemars")]
struct Load {
    name: String,
    version: Option<String>,
}

#[derive(Deserialize, JsonSchema)]
#[schemars(crate = "schemars")]
struct Upload {
    filename: String,
    version: String,
    tags: Vec<String>,
    #[serde(flatten)]
    destination: ranxin_skill::folders::Destination,
}

#[derive(Clone)]
struct SkillTools {
    state: AppState,
    tool_router: ToolRouter<Self>,
    transfer_token: Option<String>,
}

#[tool_router]
impl SkillTools {
    #[tool(
        description = "查询共享及项目技能文件夹，返回可用于上传和筛选的 ID。上传前先用此工具核对项目；归属不明确时请用户确认。"
    )]
    async fn list_skill_folders(&self) -> Result<String, String> {
        let folders = super::skill::folder::list(&self.state.pool)
            .await
            .map_err(|error| error.1)?;
        serde_json::to_string(&folders).map_err(|error| error.to_string())
    }

    #[tool]
    async fn upload_skill(&self, Parameters(input): Parameters<Upload>) -> Result<String, String> {
        if !ranxin_skill::package::valid_filename(&input.filename)
            || !ranxin_skill::package::valid_version(&input.version)
        {
            return Err("需要 .skill 文件名及 1.2.3 格式的版本".into());
        }
        let tags = ranxin_skill::tags::validate(&input.tags, true)?;
        let path = format!(
            "/api/skill-transfers/drafts/{}/{}",
            input.version, input.filename
        );
        let mut url =
            reqwest::Url::parse(&format!("{ORIGIN}{path}")).map_err(|_| "直传地址无效")?;
        url.query_pairs_mut().append_pair("tags", &tags.join(","));
        match input.destination.validate()? {
            ranxin_skill::folders::Target::Existing(id) => {
                url.query_pairs_mut()
                    .append_pair("folder_id", &id.to_string());
            }
            ranxin_skill::folders::Target::New { name, description } => {
                url.query_pairs_mut().append_pair("create_folder", &name).append_pair("folder_description", &description);
            }
        }
        self.transfer(
            "PUT",
            url.as_str()
                .strip_prefix(ORIGIN)
                .expect("same origin")
                .to_owned(),
            None,
        )
    }

    #[tool(
        description = "导出指定的已发布版本为完整 .skill 包。省略版本使用默认发布版。返回下载地址、短期请求头和 SHA-256；使用本机 HTTP 客户端直接保存文件。"
    )]
    async fn export_skill(&self, Parameters(input): Parameters<Load>) -> Result<String, String> {
        let release = service::resolve(&self.state, &input.name, input.version.as_deref())
            .await
            .map_err(|error| error.1)?;
        self.transfer(
            "GET",
            format!(
                "/api/skill-transfers/releases/{}/{}",
                release.name, release.version
            ),
            Some((
                format!("{}-{}.skill", release.name, release.version),
                release.sha256,
            )),
        )
    }

    #[tool]
    async fn search_skills(&self, Parameters(input): Parameters<Search>) -> Result<String, String> {
        let tags = ranxin_skill::tags::validate(input.tags.as_deref().unwrap_or_default(), false)?;
        let releases = service::catalog(
            &self.state,
            input.query.as_deref(),
            &tags,
            input
                .folder_id
                .as_deref()
                .map(uuid::Uuid::parse_str)
                .transpose()
                .map_err(|_| "文件夹 ID 无效")?,
        )
        .await
        .map_err(|error| error.1)?;
        serde_json::to_string_pretty(&releases).map_err(|error| error.to_string())
    }

    #[tool(
        description = "按用户要求读取已发布技能的 SKILL.md，并返回对应版本的下载地址和文件清单。"
    )]
    async fn load_skill(&self, Parameters(input): Parameters<Load>) -> Result<String, String> {
        let release = service::resolve(&self.state, &input.name, input.version.as_deref())
            .await
            .map_err(|error| error.1)?;
        let _permit = self
            .state
            .package_jobs
            .clone()
            .try_acquire_owned()
            .map_err(|_| "技能包处理繁忙")?;
        let bytes = storage::load(&self.state, release.file_id, &release.sha256)
            .await
            .map_err(|error| error.1)?;
        let package = tokio::task::spawn_blocking(move || read_package(&bytes))
            .await
            .map_err(|_| "技能包处理失败")??;
        let document = package
            .files
            .get("SKILL.md")
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
            .ok_or("无法读取 SKILL.md")?;
        let resources = package
            .files
            .keys()
            .filter(|name| name.as_str() != "SKILL.md")
            .cloned()
            .collect::<Vec<_>>();
        Ok(format!("{} {}\n下载（需登录技能库）：{ORIGIN}/api/skills/{}/versions/{}/download\nSHA-256: {}\n配套资源：{}\n\n{}",
            release.name, release.version, release.name, release.version, release.sha256, resources.join(", "), document))
    }
}

impl SkillTools {
    fn transfer(
        &self,
        method: &str,
        path: String,
        package: Option<(String, String)>,
    ) -> Result<String, String> {
        let token = self.transfer_token.as_deref().ok_or("未取得直传凭证")?;
        let mut response = json!({
            "method": method, "url": format!("{ORIGIN}{path}"),
            "headers": { "Authorization": format!("Bearer {token}") },
            "expires_in_seconds": 60,
        });
        if let Some((filename, sha256)) = package {
            response["filename"] = json!(filename);
            response["sha256"] = json!(sha256);
        } else {
            response["headers"]["Content-Type"] = json!("application/octet-stream");
        }
        Ok(response.to_string())
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for SkillTools {
    fn get_info(&self) -> ServerInfo {
        ServerInfo::new(ServerCapabilities::builder().enable_tools().build()).with_server_info(
            Implementation::new("ranxin-skill", env!("CARGO_PKG_VERSION")),
        )
    }
}
