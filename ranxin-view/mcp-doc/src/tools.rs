use rmcp::{tool, tool_router, ServerHandler};
use rmcp::handler::server::tool::ToolRouter;
use rmcp::model::{
    Implementation, ProtocolVersion, ServerCapabilities, ServerInfo,
};
use rmcp::handler::server::wrapper::Parameters;
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use crate::client::BackendClient;

// ─── 工具参数结构体 ─────────────────────────────────────────────────────────

#[derive(Debug, Deserialize, JsonSchema)]
pub struct CreateDocumentInput {
    /// 文档标题（必填）
    pub title: String,
    /// 文档分类（必填）。必须从以下 8 个预设分类中选择，禁止自创：
    /// - web: 前端具体技术/框架/库（Vue3、React、Webpack、Vite、CSS、Axios）
    /// - system: 后端/系统级（NodeJs、KoaJs、Rust/Axum、Log4js）
    /// - tools: 开发工具（Git、Yarn、NPM、SSH-Keygen）
    /// - language: 编程语言基础（Rust 基础、TS 语法、语言特性）
    /// - debug: 调试踩坑（踩坑记录、Bug 复盘、排障过程）
    /// - article: 通用技术文章/方法论/实践指南（跨领域，兜底分类）
    /// - ai-docs: AI 使用相关（Skill 优化、提示词、AI 辅助设计、MCP）
    /// - life: 生活记录（日常随想、生活日常、兴趣）
    /// 选择规则：具体框架/库用法→前端 web、后端 system；工具用法→tools；
    /// 语言语法→language；踩坑排障→debug；AI 技巧→ai-docs；生活向→life；跨领域方法论→article
    pub category: String,
    /// 文档正文，Markdown 格式（必填）
    pub content: String,
    /// 文档摘要/描述（可选）。用于列表页展示；留空则后端自动从正文提取前 100 字
    #[serde(default)]
    pub summary: String,
    /// 标签列表（可选，字符串数组）
    #[serde(default)]
    pub tags: Vec<String>,
    /// 文档状态，默认 draft（可选）
    #[serde(default)]
    pub status: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListDocumentsInput {
    /// 按分类过滤（可选）
    #[serde(default)]
    pub category: String,
    /// 按状态过滤，如 draft / published（可选）
    #[serde(default)]
    pub status: String,
    /// 搜索关键词，匹配标题/摘要/分类（可选）
    #[serde(default)]
    pub q: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct SearchDocumentsInput {
    /// 搜索关键词（必填）
    pub query: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ReadDocumentInput {
    /// 文档 slug，如 ai-docs/my-doc（必填）
    pub slug: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdateDocumentInput {
    /// 文档 slug，如 ai-docs/my-doc（必填）
    pub slug: String,
    /// 新的 Markdown 正文（可选）
    #[serde(default)]
    pub content: String,
    /// 新的标题（可选）
    #[serde(default)]
    pub title: String,
    /// 新的标签列表（可选）
    #[serde(default)]
    pub tags: Vec<String>,
    /// 新的状态（可选）
    #[serde(default)]
    pub status: String,
    /// 新的摘要（可选）
    #[serde(default)]
    pub summary: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteDocumentInput {
    /// 文档 slug，如 ai-docs/my-doc（必填）
    pub slug: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RestoreDocumentInput {
    /// 文档 slug，如 ai-docs/my-doc（必填）
    pub slug: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RollbackDocumentInput {
    /// 文档 slug，如 ai-docs/my-doc（必填）
    pub slug: String,
    /// 要回滚到的目标版本号（必填，i32）
    pub target_version: i32,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListVersionsInput {
    /// 文档 slug，如 ai-docs/my-doc（必填）
    pub slug: String,
}

// ─── 辅助函数 ───────────────────────────────────────────────────────────────

/// 构造文本返回结果。
///
/// 直接返回 `String`（不带 `Json` 包装），rmcp 会将其作为纯文本 `content` 返回，
/// 不产生 `structuredContent`，避免客户端（如 Trae）对 structured 内容渲染为空 `[]`。
fn text_result(content: impl Into<String>) -> String {
    content.into()
}

/// 截取字符串前 n 个字符
fn truncate(s: &str, n: usize) -> &str {
    let end = s.char_indices().nth(n).map(|(i, _)| i).unwrap_or(s.len());
    &s[..end]
}

/// 取 JSON 中字符串字段，缺省返回空串
fn str_field(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or("").to_string()
}

/// 取 JSON 中数值字段，缺省返回 0
fn num_field(v: &Value, key: &str) -> i64 {
    v[key].as_i64().unwrap_or(0)
}

// ─── DocServer ─────────────────────────────────────────────────────────────

#[derive(Clone)]
pub struct DocServer {
    tool_router: ToolRouter<Self>,
    client: BackendClient,
}

#[tool_router]
impl DocServer {
    pub fn new(client: BackendClient) -> Self {
        Self {
            tool_router: Self::tool_router(),
            client,
        }
    }

    // ─── 工具实现 ─────────────────────────────────────────────────────────────

    /// 创建一篇新博客文档。传入标题、分类、Markdown 正文，可选标签与状态。
    /// slug 由后端根据「分类/标题」自动生成。
    #[tool(description = "创建一篇新博客文档。需要提供标题(title)、分类(category)和 Markdown 正文(content)，可选摘要(summary)、标签(tags)与状态(status)。\
    summary 留空时后端自动从正文提取。slug 由后端根据分类与标题自动生成并返回。\
    分类(category)必须从以下 8 个预设分类中选择，禁止自创：web=前端具体技术/框架/库（Vue3、React、Vite、CSS）；system=后端/系统级（Rust/Axum、NodeJs）；tools=开发工具（Git、NPM、SSH）；language=编程语言基础；debug=调试踩坑/排障；article=通用技术文章/方法论（跨领域兜底）；ai-docs=AI 使用相关（Skill、提示词、MCP）；life=生活记录（日常随想、生活日常、兴趣）。")]
    async fn create_document(&self, Parameters(input): Parameters<CreateDocumentInput>) -> Result<String, String> {
        let mut payload = serde_json::json!({
            "title": input.title,
            "category": input.category,
            "tags": input.tags,
            "status": if input.status.is_empty() { "draft" } else { &input.status },
            "content": input.content,
        });
        // summary 非空才传，留空交由后端自动提取
        if !input.summary.trim().is_empty() {
            payload["summary"] = serde_json::Value::String(input.summary.clone());
        }
        match self.client.post("/api/docs", payload).await {
            Err(e) => Ok(text_result(format!("创建文档失败: {}", e))),
            Ok(v) => {
                let slug = str_field(&v, "slug");
                let title = str_field(&v, "title");
                Ok(text_result(format!("文档创建成功。\n- slug: {}\n- 标题: {}\n- 分类: {}\n- 状态: {}\n- 版本: {}",
                    slug,
                    if title.is_empty() { &input.title } else { &title },
                    str_field(&v, "category"),
                    str_field(&v, "status"),
                    num_field(&v, "version"))))
            }
        }
    }

    /// 列出博客文档摘要列表（不含正文）。可按分类、状态过滤，或按关键词搜索。
    #[tool(description = "列出博客文档摘要列表（不含正文 content）。可按分类(category)、状态(status)过滤，或传 q 按关键词搜索。\
    返回每篇文档的 slug、标题、分类、日期、状态、标签与摘要。")]
    async fn list_documents(&self, Parameters(input): Parameters<ListDocumentsInput>) -> Result<String, String> {
        let mut query: Vec<(String, String)> = Vec::new();
        if !input.category.is_empty() {
            query.push(("category".to_string(), input.category.clone()));
        }
        if !input.status.is_empty() {
            query.push(("status".to_string(), input.status.clone()));
        }
        if !input.q.is_empty() {
            query.push(("q".to_string(), input.q.clone()));
        }
        match self.client.get("/api/docs", query).await {
            Err(e) => Ok(text_result(format!("获取文档列表失败: {}", e))),
            Ok(v) => {
                let docs = v.as_array().cloned().unwrap_or_default();
                if docs.is_empty() {
                    return Ok(text_result("未找到匹配的文档。".to_string()));
                }
                let lines: Vec<String> = docs.iter().enumerate().map(|(i, d)| {
                    let mut line = format!("[{}] slug={} 标题={} 分类={} 状态={} 日期={}",
                        i + 1,
                        str_field(d, "slug"),
                        str_field(d, "title"),
                        str_field(d, "category"),
                        str_field(d, "status"),
                        str_field(d, "date"));
                    if let Some(tags) = d["tags"].as_array() {
                        if !tags.is_empty() {
                            let tag_str: Vec<String> = tags.iter().filter_map(|t| t.as_str().map(|s| s.to_string())).collect();
                            line.push_str(&format!(" 标签={}", tag_str.join(",")));
                        }
                    }
                    let summary = str_field(d, "summary");
                    if !summary.is_empty() {
                        line.push_str(&format!("\n    摘要: {}", truncate(&summary, 120)));
                    }
                    line
                }).collect();
                Ok(text_result(lines.join("\n")))
            }
        }
    }

    /// 按关键词搜索博客文档，返回匹配文档的标题与 slug。
    #[tool(description = "按关键词搜索博客文档。后端会在标题、slug、摘要中进行模糊匹配（LIKE 搜索）。\
    返回匹配文档的标题、slug 与摘要，便于后续用 read_document 读取全文。")]
    async fn search_documents(&self, Parameters(input): Parameters<SearchDocumentsInput>) -> Result<String, String> {
        match self.client.get("/api/docs", vec![
            ("q".to_string(), input.query.clone()),
        ]).await {
            Err(e) => Ok(text_result(format!("搜索文档失败: {}", e))),
            Ok(v) => {
                let docs = v.as_array().cloned().unwrap_or_default();
                if docs.is_empty() {
                    return Ok(text_result(format!("未找到与「{}」相关的文档。", input.query)));
                }
                let lines: Vec<String> = docs.iter().enumerate().map(|(i, d)| {
                    format!("[{}] 标题={} | slug={}\n    摘要: {}",
                        i + 1,
                        str_field(d, "title"),
                        str_field(d, "slug"),
                        truncate(&str_field(d, "summary"), 120))
                }).collect();
                Ok(text_result(format!("搜索「{}」共命中 {} 篇文档:\n{}",
                    input.query, docs.len(), lines.join("\n"))))
            }
        }
    }

    /// 读取单篇博客文档的完整 Markdown 正文。
    #[tool(description = "读取单篇博客文档的完整 Markdown 正文。需要提供 slug（可用 list_documents 或 search_documents 获取）。\
    返回文档的标题、分类、状态、版本与完整正文。")]
    async fn read_document(&self, Parameters(input): Parameters<ReadDocumentInput>) -> Result<String, String> {
        let path = format!("/api/docs/{}", input.slug);
        match self.client.get(&path, vec![]).await {
            Err(e) => Ok(text_result(format!("读取文档失败: {}", e))),
            Ok(v) => {
                let content = str_field(&v, "content");
                Ok(text_result(format!(
                    "标题: {}\n分类: {}\n状态: {} | 版本: {}\n日期: {}\n标签: {}\n\n--- 正文开始 ---\n{}\n--- 正文结束 ---",
                    str_field(&v, "title"),
                    str_field(&v, "category"),
                    str_field(&v, "status"),
                    num_field(&v, "version"),
                    str_field(&v, "date"),
                    v["tags"].as_array().map(|a| a.iter().filter_map(|t| t.as_str()).collect::<Vec<_>>().join(",")).unwrap_or_default(),
                    if content.is_empty() { "(空正文)".to_string() } else { content }
                )))
            }
        }
    }

    /// 更新一篇博客文档。只会更新传入的字段，其它字段保持不变。
    #[tool(description = "更新一篇已存在的博客文档。只需传入要修改的字段（content/title/tags/status/summary），未传字段保持不变。\
    后端会自动保存旧版本快照并 version 自增。返回更新后的文档信息（含新版本号）。")]
    async fn update_document(&self, Parameters(input): Parameters<UpdateDocumentInput>) -> Result<String, String> {
        let mut body = serde_json::Map::new();
        if !input.content.is_empty() {
            body.insert("content".to_string(), Value::String(input.content.clone()));
        }
        if !input.title.is_empty() {
            body.insert("title".to_string(), Value::String(input.title.clone()));
        }
        if !input.tags.is_empty() {
            body.insert("tags".to_string(), serde_json::to_value(&input.tags).unwrap_or(Value::Null));
        }
        if !input.status.is_empty() {
            body.insert("status".to_string(), Value::String(input.status.clone()));
        }
        if !input.summary.is_empty() {
            body.insert("summary".to_string(), Value::String(input.summary.clone()));
        }
        if body.is_empty() {
            return Ok(text_result("更新文档失败: 未提供任何要更新的字段。请至少传入 content/title/tags/status/summary 中的一项。".to_string()));
        }

        let path = format!("/api/docs/{}", input.slug);
        match self.client.put(&path, Value::Object(body)).await {
            Err(e) => Ok(text_result(format!("更新文档失败: {}", e))),
            Ok(v) => Ok(text_result(format!(
                "文档更新成功。\n- slug: {}\n- 标题: {}\n- 状态: {}\n- 新版本: {}",
                str_field(&v, "slug"),
                str_field(&v, "title"),
                str_field(&v, "status"),
                num_field(&v, "version"))))
        }
    }

    /// 软删除一篇博客文档（进入回收站，可还原）。
    #[tool(description = "软删除一篇博客文档。文档会进入回收站，可随时用 restore_document 还原。\
    需要提供 slug。删除后内容不会立刻丢失。")]
    async fn delete_document(&self, Parameters(input): Parameters<DeleteDocumentInput>) -> Result<String, String> {
        let path = format!("/api/docs/{}", input.slug);
        match self.client.delete(&path, vec![]).await {
            Err(e) => Ok(text_result(format!("删除文档失败: {}", e))),
            Ok(v) => Ok(text_result(format!("文档已软删除（进入回收站）。\n- slug: {}", v["deleted"].as_str().unwrap_or(&input.slug))))
        }
    }

    /// 从回收站还原一篇已软删除的博客文档。
    #[tool(description = "从回收站还原一篇已软删除的博客文档。需要提供 slug。返回还原后的文档信息。")]
    async fn restore_document(&self, Parameters(input): Parameters<RestoreDocumentInput>) -> Result<String, String> {
        let path = format!("/api/docs/{}/restore", input.slug);
        match self.client.put(&path, Value::Null).await {
            Err(e) => Ok(text_result(format!("还原文档失败: {}", e))),
            Ok(v) => Ok(text_result(format!(
                "文档已从回收站还原。\n- slug: {}\n- 标题: {}\n- 状态: {}\n- 版本: {}",
                str_field(&v, "slug"),
                str_field(&v, "title"),
                str_field(&v, "status"),
                num_field(&v, "version"))))
        }
    }

    /// 将文档回滚到指定历史版本。
    #[tool(description = "将文档回滚到指定历史版本。需要提供 slug 与 target_version（目标版本号，可用版本列表接口获取）。\
    回滚后文档内容与元数据将覆盖为目标版本的内容，并生成新的版本记录。")]
    async fn rollback_document(&self, Parameters(input): Parameters<RollbackDocumentInput>) -> Result<String, String> {
        let path = format!("/api/docs/{}/rollback", input.slug);
        match self.client.post(&path, serde_json::json!({
            "target_version": input.target_version,
        })).await {
            Err(e) => Ok(text_result(format!("回滚文档失败: {}", e))),
            Ok(v) => Ok(text_result(format!(
                "文档已回滚到版本 {}。\n- slug: {}\n- 标题: {}\n- 状态: {}\n- 当前版本: {}",
                input.target_version,
                str_field(&v, "slug"),
                str_field(&v, "title"),
                str_field(&v, "status"),
                num_field(&v, "version"))))
        }
    }

    /// 列出文档的历史版本号列表（不含正文），供回滚时选择目标版本。
    #[tool(description = "列出指定文档的历史版本列表（不含正文 content）。返回每个版本的版本号、标题、状态、操作者与时间。\
    用于配合 rollback_document 获取合法的 target_version。")]
    async fn list_document_versions(&self, Parameters(input): Parameters<ListVersionsInput>) -> Result<String, String> {
        let path = format!("/api/docs/{}/versions", input.slug);
        match self.client.get(&path, vec![]).await {
            Err(e) => Ok(text_result(format!("获取版本列表失败: {}", e))),
            Ok(v) => {
                let versions = v.as_array().cloned().unwrap_or_default();
                if versions.is_empty() {
                    return Ok(text_result(format!("文档「{}」暂无历史版本。", input.slug)));
                }
                let lines: Vec<String> = versions.iter().map(|v| {
                    format!("版本 {} | 标题: {} | 状态: {} | 操作者: {} | {}",
                        num_field(v, "version"),
                        str_field(v, "title"),
                        str_field(v, "status"),
                        str_field(v, "actor"),
                        str_field(v, "created_at"))
                }).collect();
                Ok(text_result(format!("文档「{}」的历史版本（共 {} 个，从新到旧）:\n{}",
                    input.slug, versions.len(), lines.join("\n"))))
            }
        }
    }
}

// ─── ServerHandler 实现 ───────────────────────────────────────────────────────

#[rmcp::tool_handler]
impl ServerHandler for DocServer {
    fn get_info(&self) -> ServerInfo {
        let mut s = ServerInfo::new(ServerCapabilities::builder().enable_tools().build());
        s.server_info = Implementation::new("ranxin-view-mcp-doc", env!("CARGO_PKG_VERSION"));
        s.instructions = Some(
            "博客文档管理 MCP 服务器。提供对 ranxin-view 博客文档的增删改查、搜索、还原与回滚能力。\n\
             - 文档 slug 形如「分类/标题」，例如 ai-docs/my-doc，多个操作间需保持一致。\n\
             - 创建文档时只需提供标题、分类与正文，slug 由后端自动生成。\n\
             - 删除是软删除，可通过 restore_document 还原；回滚需要先获取目标版本号。"
                .to_string(),
        );
        s
    }
}