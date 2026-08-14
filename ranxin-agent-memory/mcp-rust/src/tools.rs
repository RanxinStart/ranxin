use rmcp::{tool, tool_router, ServerHandler};
use rmcp::handler::server::tool::ToolRouter;
use rmcp::model::{
    Implementation, ProtocolVersion, ServerCapabilities, ServerInfo,
};
use rmcp::handler::server::wrapper::{Parameters, Json};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::client::BackendClient;
use crate::context::API_KEY;

// ─── 工具函数 ─────────────────────────────────────────────────────────────────

/// MCP 工具统一返回结构。
///
/// MCP 规范要求 tool 的 `outputSchema` 根类型必须是 `object`，不能直接返回 `string`，
/// 因此所有工具把格式化文本包装进 `content` 字段，rmcp 依据该结构生成合法 outputSchema。
#[derive(Debug, Clone, Serialize, JsonSchema)]
pub struct TextResult {
    /// 返回给 AI 的文本内容
    pub content: String,
}

/// 构造文本返回结果（供各工具 `Ok(text_result(...))` 使用）
fn text_result(content: impl Into<String>) -> Json<TextResult> {
    Json(TextResult {
        content: content.into(),
    })
}

/// 将搜索结果格式化为可读字符串（同 Python 版 _format_search_results）
fn format_search_results(results: &[Value], not_found: &str) -> String {
    if results.is_empty() {
        return not_found.to_string();
    }
    let mut lines = Vec::new();
    for (i, r) in results.iter().enumerate() {
        let mem_id = r["id"].as_str().unwrap_or("");
        let kind: String = r["memory_kind"].as_str().unwrap_or("").chars().take(12).collect();
        let cred = r["credibility"].as_f64().unwrap_or(1.0);
        let sim = r.get("score")
            .or_else(|| r.get("similarity"))
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);
        let content = r["content"].as_str().unwrap_or("");
        lines.push(format!(
            "[{}] id={} kind={} 可信度={:.2} 相似度={:.2}\n    内容: {}",
            i + 1, mem_id, kind, cred, sim, content
        ));
    }
    lines.push(String::new());
    lines.push("提示: 可使用上述 id 值调用 delete_memories 删除或 feedback_memory 反馈信任度。".to_string());
    lines.join("\n")
}

/// 空 project_name 时回退为 "default"
fn pname(s: &str) -> &str {
    if s.is_empty() { "default" } else { s }
}

/// 截取字符串前 n 个字符
fn truncate(s: &str, n: usize) -> &str {
    let end = s.char_indices().nth(n).map(|(i, _)| i).unwrap_or(s.len());
    &s[..end]
}

fn default_true() -> bool { true }
fn default_5() -> u32 { 5 }
fn default_10() -> u32 { 10 }
fn default_50() -> u32 { 50 }

// ─── 工具参数结构体 ───────────────────────────────────────────────────────────

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RememberUserFactInput {
    /// 要记住的文本或陈述
    pub text: String,
    /// True 时系统通过 LLM 提取关键事实；False 时原始文本原样存储（默认 true）
    #[serde(default = "default_true")]
    pub infer: bool,
    /// 此记忆关联的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct StoreProjectKnowledgeInput {
    /// 文档的完整 Markdown 文本
    pub content: String,
    /// 文档的描述性标题（可选）
    #[serde(default)]
    pub title: String,
    /// 此文档所属的项目名称（必填）
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct SearchUserMemoryInput {
    /// 自然语言搜索查询
    pub query: String,
    /// 返回的最大结果数（默认 5）
    #[serde(default = "default_5")]
    pub limit: u32,
    /// 要搜索的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct SearchProjectKnowledgeInput {
    /// 自然语言搜索查询
    pub query: String,
    /// 返回的最大结果数（默认 5）
    #[serde(default = "default_5")]
    pub limit: u32,
    /// 要搜索的项目名称（必填）
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct LoadDesignPhilosophyInput {
    /// 要加载的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
    /// 返回的最大结果数（默认 10）
    #[serde(default = "default_10")]
    pub limit: u32,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RememberDesignPhilosophyInput {
    /// 设计哲学的描述
    pub text: String,
    /// 关联的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RecordArchitectureDecisionInput {
    /// 决策内容（如 "使用 pgvector 而非 Pinecone"）
    pub decision: String,
    /// 决策原因（可选）
    #[serde(default)]
    pub rationale: String,
    /// 考虑过的替代方案（可选）
    #[serde(default)]
    pub alternatives: String,
    /// 关联的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct SearchArchitectureDecisionInput {
    /// 自然语言搜索查询
    pub query: String,
    /// 返回的最大结果数（默认 5）
    #[serde(default = "default_5")]
    pub limit: u32,
    /// 要搜索的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct RememberEpisodicInput {
    /// 短期上下文的描述
    pub text: String,
    /// 关联的项目名称（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListMemoriesInput {
    /// 返回的最大结果数（默认 50）
    #[serde(default = "default_50")]
    pub limit: u32,
    /// 设为 true 时列出项目文档，false 时列出用户记忆（默认 false）
    #[serde(default)]
    pub list_project: bool,
    /// 限定到特定项目（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeleteMemoriesInput {
    /// 要删除的记忆 ID 列表（从 list_memories 或搜索结果中获取）
    pub memory_ids: Vec<String>,
    /// 删除操作的项目范围（可选）
    #[serde(default)]
    pub project_name: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct FeedbackMemoryInput {
    /// 记忆 ID（从 list_memories 或搜索结果中获取）
    pub memory_id: String,
    /// 1 表示有用/正确，-1 表示错误/无用
    pub rating: i32,
}

// ─── MemoryServer ─────────────────────────────────────────────────────────────

#[derive(Clone)]
pub struct MemoryServer {
    tool_router: ToolRouter<Self>,
    client: BackendClient,
}

#[tool_router]
impl MemoryServer {
    pub fn new(client: BackendClient) -> Self {
        Self {
            tool_router: Self::tool_router(),
            client,
        }
    }

    /// 从 task_local 读取当前请求的 API Key
    fn api_key(&self) -> String {
        API_KEY.try_with(|k| k.clone()).unwrap_or_default()
    }

    // ─── 工具实现 ─────────────────────────────────────────────────────────────

    #[tool(description = "\
向系统添加一条新的用户/聊天记忆。\
每当用户分享关于自己的个人信息、偏好、习惯、观点、经历或生活相关的事实时调用。\
不要为技术性项目讨论调用此工具，那些应使用 store_project_knowledge 等专用工具。")]
    async fn remember_user_fact(&self, Parameters(input): Parameters<RememberUserFactInput>) -> Result<Json<TextResult>, String> {
        let result = self._remember_user_fact(input).await;
        Ok(text_result(result))
    }
    async fn _remember_user_fact(&self, input: RememberUserFactInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.post("/api/memories", &self.api_key(), serde_json::json!({
            "content": input.text,
            "project_name": pn,
            "client_name": "",
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => {
                let facts = v["facts"].as_array().map(|a| a.len()).unwrap_or(0);
                if facts > 0 {
                    format!("已添加 {} 条记忆/事实", facts)
                } else {
                    let stored = v["stored_content"].as_str().unwrap_or(&input.text);
                    format!("已添加记忆: {}...", truncate(stored, 80))
                }
            }
        }
    }

    #[tool(description = "\
向项目知识库添加项目文档（Markdown 格式）。文档会被分块存储，支持后续语义搜索检索。\
用于存储项目规范、编码标准、架构文档、Runbook、README、API 文档等任何项目级知识。")]
    async fn store_project_knowledge(&self, Parameters(input): Parameters<StoreProjectKnowledgeInput>) -> Result<Json<TextResult>, String> {
        let result = self._store_project_knowledge(input).await;
        Ok(text_result(result))
    }
    async fn _store_project_knowledge(&self, input: StoreProjectKnowledgeInput) -> String {
        if input.project_name.is_empty() {
            return "错误: 项目文档必须指定 project_name。请使用项目根目录名或正式项目名。".to_string();
        }
        let path = format!("/api/projects/{}/documents", input.project_name);
        match self.client.post(&path, &self.api_key(), serde_json::json!({
            "content": input.content,
            "title": input.title,
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => {
                let chunks = v["chunks"].as_array().map(|a| a.len()).unwrap_or(0);
                format!("文档 '{}' 已添加到项目 '{}'，共 {} 个分块",
                    if input.title.is_empty() { "未命名" } else { &input.title },
                    input.project_name, chunks)
            }
        }
    }

    #[tool(description = "\
搜索个人用户记忆和聊天事实。用于回答关于用户偏好、习惯、背景等问题。")]
    async fn search_user_memory(&self, Parameters(input): Parameters<SearchUserMemoryInput>) -> Result<Json<TextResult>, String> {
        let result = self._search_user_memory(input).await;
        Ok(text_result(result))
    }
    async fn _search_user_memory(&self, input: SearchUserMemoryInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.get("/api/memories/search", &self.api_key(), vec![
            ("q".to_string(), input.query),
            ("limit".to_string(), input.limit.to_string()),
            ("project_name".to_string(), pn),
        ]).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => {
                let results = v["results"].as_array().cloned().unwrap_or_default();
                format_search_results(&results, "未找到相关记忆。")
            }
        }
    }

    #[tool(description = "\
搜索项目文档和技术知识。用于回答关于项目架构、编码模式、文档等任何项目相关问题。")]
    async fn search_project_knowledge(&self, Parameters(input): Parameters<SearchProjectKnowledgeInput>) -> Result<Json<TextResult>, String> {
        let result = self._search_project_knowledge(input).await;
        Ok(text_result(result))
    }
    async fn _search_project_knowledge(&self, input: SearchProjectKnowledgeInput) -> String {
        if input.project_name.is_empty() {
            return "错误: 项目知识搜索必须指定 project_name。".to_string();
        }
        let path = format!("/api/projects/{}/search", input.project_name);
        match self.client.post(&path, &self.api_key(), serde_json::json!({
            "q": input.query,
            "limit": input.limit,
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => {
                let results = v["results"].as_array().cloned().unwrap_or_default();
                format_search_results(&results, "未找到相关项目知识。")
            }
        }
    }

    #[tool(description = "\
加载项目的设计哲学和核心原则。架构设计、技术选型、Agent 规划时必须调用。")]
    async fn load_design_philosophy(&self, Parameters(input): Parameters<LoadDesignPhilosophyInput>) -> Result<Json<TextResult>, String> {
        let result = self._load_design_philosophy(input).await;
        Ok(text_result(result))
    }
    async fn _load_design_philosophy(&self, input: LoadDesignPhilosophyInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.get("/api/memories", &self.api_key(), vec![
            ("limit".to_string(), input.limit.to_string()),
            ("project_name".to_string(), pn),
            ("kinds".to_string(), "design_philosophy".to_string()),
        ]).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => {
                let items = v["list"].as_array().cloned().unwrap_or_default();
                format_search_results(&items, "未找到相关设计哲学。")
            }
        }
    }

    #[tool(description = "\
存储一条设计哲学/核心原则。只存全局性的、不应轻易改变的设计理念。\
普通用户偏好用 remember_user_fact，具体技术决策用 record_architecture_decision。")]
    async fn remember_design_philosophy(&self, Parameters(input): Parameters<RememberDesignPhilosophyInput>) -> Result<Json<TextResult>, String> {
        let result = self._remember_design_philosophy(input).await;
        Ok(text_result(result))
    }
    async fn _remember_design_philosophy(&self, input: RememberDesignPhilosophyInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.post("/api/memories/philosophy", &self.api_key(), serde_json::json!({
            "content": input.text,
            "project_name": pn,
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(_) => format!("已添加设计哲学: {}...", truncate(&input.text, 80)),
        }
    }

    #[tool(description = "\
记录一条架构决策（类似 ADR）。记录为什么选/不选某个技术方案。\
做出了重要的技术选型决策时调用。")]
    async fn record_architecture_decision(&self, Parameters(input): Parameters<RecordArchitectureDecisionInput>) -> Result<Json<TextResult>, String> {
        let result = self._record_architecture_decision(input).await;
        Ok(text_result(result))
    }
    async fn _record_architecture_decision(&self, input: RecordArchitectureDecisionInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.post("/api/memories/decision", &self.api_key(), serde_json::json!({
            "decision": input.decision,
            "rationale": input.rationale,
            "alternatives": input.alternatives,
            "project_name": pn,
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(_) => format!("已记录架构决策: {}...", truncate(&input.decision, 80)),
        }
    }

    #[tool(description = "\
搜索架构决策记录，回答'为什么这样设计'时使用。")]
    async fn search_architecture_decision(&self, Parameters(input): Parameters<SearchArchitectureDecisionInput>) -> Result<Json<TextResult>, String> {
        let result = self._search_architecture_decision(input).await;
        Ok(text_result(result))
    }
    async fn _search_architecture_decision(&self, input: SearchArchitectureDecisionInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.get("/api/memories/search", &self.api_key(), vec![
            ("q".to_string(), input.query),
            ("limit".to_string(), input.limit.to_string()),
            ("project_name".to_string(), pn),
            ("kinds".to_string(), "architecture_decision".to_string()),
        ]).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => {
                let results = v["results"].as_array().cloned().unwrap_or_default();
                format_search_results(&results, "未找到相关架构决策。")
            }
        }
    }

    #[tool(description = "\
存储短期工作上下文（会话记忆）。这类记忆会自动衰减，7天后权重降低。\
用于记录当前正在调试的问题或短期工作状态。")]
    async fn remember_episodic(&self, Parameters(input): Parameters<RememberEpisodicInput>) -> Result<Json<TextResult>, String> {
        let result = self._remember_episodic(input).await;
        Ok(text_result(result))
    }
    async fn _remember_episodic(&self, input: RememberEpisodicInput) -> String {
        let pn = pname(&input.project_name).to_string();
        match self.client.post("/api/memories/episodic", &self.api_key(), serde_json::json!({
            "content": input.text,
            "project_name": pn,
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(_) => format!("已添加短期工作上下文: {}...", truncate(&input.text, 80)),
        }
    }

    #[tool(description = "\
列出所有已存储的记忆或项目文档。返回完整的记忆 ID，可用于后续的删除或信任度反馈操作。\
list_project=true 时列出项目文档列表，false 时列出用户记忆。")]
    async fn list_memories(&self, Parameters(input): Parameters<ListMemoriesInput>) -> Result<Json<TextResult>, String> {
        let result = self._list_memories(input).await;
        Ok(text_result(result))
    }
    async fn _list_memories(&self, input: ListMemoriesInput) -> String {
        let pn = pname(&input.project_name).to_string();

        if input.list_project {
            let path = format!("/api/projects/{}/documents", pn);
            match self.client.get(&path, &self.api_key(), vec![
                ("limit".to_string(), input.limit.to_string()),
            ]).await {
                Err(e) => format!("错误: {}", e),
                Ok(v) => {
                    let docs = v["list"].as_array().cloned().unwrap_or_default();
                    if docs.is_empty() {
                        return "该项目暂无文档。".to_string();
                    }
                    docs.iter().enumerate().map(|(i, d)| {
                        format!("[{}] doc_id={} 分块数={} 状态={} 标题={}",
                            i + 1,
                            d["doc_id"].as_str().unwrap_or(""),
                            d["chunk_count"].as_u64().unwrap_or(0),
                            d["status"].as_str().unwrap_or("active"),
                            d["title"].as_str().unwrap_or("未命名"),
                        )
                    }).collect::<Vec<_>>().join("\n")
                }
            }
        } else {
            match self.client.get("/api/memories", &self.api_key(), vec![
                ("limit".to_string(), input.limit.to_string()),
                ("project_name".to_string(), pn),
            ]).await {
                Err(e) => format!("错误: {}", e),
                Ok(v) => {
                    let memories = v["list"].as_array().cloned().unwrap_or_default();
                    if memories.is_empty() {
                        return "暂无存储的记忆。".to_string();
                    }
                    let mut lines: Vec<String> = memories.iter().take(20).enumerate().map(|(i, m)| {
                        let kind: String = m["memory_kind"].as_str().unwrap_or("").chars().take(12).collect();
                        format!("[{}] id={} kind={} 可信度={:.2}\n    内容: {}",
                            i + 1,
                            m["id"].as_str().unwrap_or(""),
                            kind,
                            m["credibility"].as_f64().unwrap_or(1.0),
                            m["content"].as_str().unwrap_or(""),
                        )
                    }).collect();
                    lines.push(String::new());
                    lines.push("提示: 可使用上述 id 值调用 delete_memories 删除或 feedback_memory 反馈信任度。".to_string());
                    lines.join("\n")
                }
            }
        }
    }

    #[tool(description = "\
根据记忆 ID 批量删除记忆。ID 可从 list_memories 或搜索工具的返回结果中获取。\
会依次尝试删除用户记忆，若失败则尝试删除项目文档。")]
    async fn delete_memories(&self, Parameters(input): Parameters<DeleteMemoriesInput>) -> Result<Json<TextResult>, String> {
        let result = self._delete_memories(input).await;
        Ok(text_result(result))
    }
    async fn _delete_memories(&self, input: DeleteMemoriesInput) -> String {
        let pn = pname(&input.project_name).to_string();
        let mut deleted = 0usize;

        for mid in &input.memory_ids {
            // 先尝试删除用户记忆
            let r1 = self.client.delete(
                &format!("/api/memories/{}", mid),
                &self.api_key(),
                vec![("project_name".to_string(), pn.clone())],
            ).await;

            if r1.is_ok() {
                deleted += 1;
            } else {
                // 回退：尝试删除项目文档
                let r2 = self.client.delete(
                    &format!("/api/projects/{}/documents/{}", pn, mid),
                    &self.api_key(),
                    vec![],
                ).await;
                if r2.is_ok() {
                    deleted += 1;
                }
            }
        }

        format!("已删除 {} 条记忆", deleted)
    }

    #[tool(description = "\
对记忆进行信任度反馈。rating=1 表示有用/正确，rating=-1 表示错误/无用。\
此操作会调整记忆的可信度评分，影响未来的搜索排序。")]
    async fn feedback_memory(&self, Parameters(input): Parameters<FeedbackMemoryInput>) -> Result<Json<TextResult>, String> {
        let result = self._feedback_memory(input).await;
        Ok(text_result(result))
    }
    async fn _feedback_memory(&self, input: FeedbackMemoryInput) -> String {
        let path = format!("/api/memories/{}/feedback", input.memory_id);
        match self.client.post(&path, &self.api_key(), serde_json::json!({
            "rating": input.rating,
        })).await {
            Err(e) => format!("错误: {}", e),
            Ok(v) => format!(
                "反馈已生效。记忆可信度: {:.2} (累计使用 {} 次，{} 次好评 / {} 次差评)",
                v["credibility"].as_f64().unwrap_or(0.0),
                v["use_count"].as_u64().unwrap_or(0),
                v["success_count"].as_u64().unwrap_or(0),
                v["fail_count"].as_u64().unwrap_or(0),
            ),
        }
    }
}

// ─── ServerHandler 实现 ───────────────────────────────────────────────────────

#[rmcp::tool_handler]
impl ServerHandler for MemoryServer {
    fn get_info(&self) -> ServerInfo {
        let mut s = ServerInfo::new(ServerCapabilities::builder().enable_tools().build());
        s.server_info = Implementation::new("ranxin-agent-memory-mcp", env!("CARGO_PKG_VERSION"));
        s.instructions = Some(
            "记忆管理 MCP 服务器。提供用户记忆、项目知识、设计哲学、架构决策等多维度记忆管理工具。\n\
             - project_name 使用项目根目录名称（如 \"ranxin-agent-memory\"），同一项目的所有调用必须保持一致。\n\
             - 日常聊天/个人偏好不需要传 project_name，正在某个项目中编码时必须传入。"
                .to_string(),
        );
        s
    }
}
