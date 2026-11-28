#[path = "../local/cache.rs"]
mod cache;
#[path = "../local/client.rs"]
mod client;

use client::Client;
use rmcp::{
    handler::server::{tool::ToolRouter, wrapper::Parameters},
    model::{Implementation, ServerCapabilities, ServerInfo},
    schemars::{self, JsonSchema},
    tool, tool_handler, tool_router, ServerHandler, ServiceExt,
};
use serde::Deserialize;
use std::sync::Arc;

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
    path: std::path::PathBuf,
    version: String,
    tags: Vec<String>,
    #[serde(flatten)]
    destination: ranxin_skill::folders::Destination,
}

#[derive(Deserialize, JsonSchema)]
#[schemars(crate = "schemars")]
struct Export {
    name: String,
    version: Option<String>,
    directory: std::path::PathBuf,
}

#[derive(Clone)]
struct Skills {
    client: Arc<Client>,
    tool_router: ToolRouter<Self>,
}

#[tool_router]
impl Skills {
    #[tool(
        description = "查询共享及项目技能文件夹，返回可用于上传和筛选的 ID。上传前先核对项目，归属不明确时请用户确认。"
    )]
    async fn list_skill_folders(&self) -> Result<String, String> {
        self.client.folders().await
    }

    #[tool]
    async fn upload_skill(&self, Parameters(input): Parameters<Upload>) -> Result<String, String> {
        self.client
            .upload(&input.path, &input.version, &input.tags, &input.destination)
            .await
    }

    #[tool(
        description = "导出已发布技能为 .skill 文件，保存到指定的本机绝对目录。省略版本使用默认发布版，已有文件会保留。"
    )]
    async fn export_skill(&self, Parameters(input): Parameters<Export>) -> Result<String, String> {
        let release = self
            .client
            .resolve(&input.name, input.version.as_deref())
            .await?;
        let path = self.client.export(&release, &input.directory).await?;
        Ok(format!(
            "已保存 {}\nSHA-256: {}",
            path.display(),
            release.sha256
        ))
    }

    #[tool]
    async fn search_skills(&self, Parameters(input): Parameters<Search>) -> Result<String, String> {
        let releases = self
            .client
            .search(
                input.query.as_deref(),
                input.tags.as_deref().unwrap_or_default(),
                input.folder_id.as_deref(),
            )
            .await?;
        serde_json::to_string_pretty(&releases).map_err(|error| error.to_string())
    }

    #[tool(
        description = "在用户明确要求使用技能时，加载指定的已发布版本。下载时校验并解压文件，返回 SKILL.md、版本及资源位置。"
    )]
    async fn load_skill(&self, Parameters(input): Parameters<Load>) -> Result<String, String> {
        let release = self
            .client
            .resolve(&input.name, input.version.as_deref())
            .await?;
        let cached = self.client.prepare(&release).await?;
        let resources = if cached.files.is_empty() {
            "无".into()
        } else {
            cached.files.join(", ")
        };
        Ok(format!(
            "{} {}\n技能目录：{}\n配套资源：{}\n\n{}",
            release.name,
            release.version,
            cached.path.display(),
            resources,
            cached.document
        ))
    }
}

#[tool_handler(router = self.tool_router)]
impl ServerHandler for Skills {
    fn get_info(&self) -> ServerInfo {
        ServerInfo::new(ServerCapabilities::builder().enable_tools().build()).with_server_info(
            Implementation::new("ranxin-skill", env!("CARGO_PKG_VERSION")),
        )
    }
}

fn main() -> Result<(), String> {
    Err("MCP 已停用，请通过 ranxin-skill 调用 HTTP Agent API。".into())
}

#[allow(dead_code)]
async fn run_mcp() -> Result<(), String> {
    let client = Arc::new(Client::from_env()?);
    let arguments: Vec<_> = std::env::args().skip(1).collect();
    if let [command, username] = arguments.as_slice() {
        if command == "login" {
            return client.login(username).await;
        }
    }
    if !arguments.is_empty() {
        return Err("用法：ranxin-skill-mcp [login <用户名>]".into());
    }
    let service = Skills {
        client,
        tool_router: ranxin_skill::tags::describe_tools(Skills::tool_router()),
    }
    .serve(rmcp::transport::stdio())
    .await
    .map_err(|error| error.to_string())?;
    service.waiting().await.map_err(|error| error.to_string())?;
    Ok(())
}
