//! 照片日记 MCP 工具集（PhotoServer）。
//!
//! 通过 HTTP 请求头 `target: photo` 选择本工具集（见 main.rs 分发逻辑），
//! 未传 target 时默认仍是博客文档工具集（DocServer）。
//!
//! 全部工具走后端 `/api/photos/*`（X-API-Key 鉴权，由 BackendClient 自动附带），
//! 后端把 API Key 调用的 source 登记为 `mcp`，便于区分自动处理链路。

use rmcp::handler::server::tool::ToolRouter;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{Implementation, ServerCapabilities, ServerInfo};
use rmcp::{tool, tool_router, ServerHandler};
use schemars::JsonSchema;
use serde::Deserialize;
use serde_json::Value;

use crate::client::BackendClient;

// ─── 工具参数结构体 ─────────────────────────────────────────────────────────

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UploadPhotoDiaryInput {
    /// 原始文件名（必填，用于展示与扩展名推断），如 2026-09-20_153000-AB12.jpg
    pub filename: String,
    /// 图片 MIME 类型（必填）：image/jpeg | image/png | image/webp | image/gif
    pub content_type: String,
    /// 图片二进制内容的 base64 编码（必填，纯 base64 不带 data: 前缀；单图上限 30MB）
    pub data_base64: String,
    /// 日记标题（可选）
    #[serde(default)]
    pub title: String,
    /// 日记正文（可选，用户在画廊点击卡片打开时展示的画面文案）
    #[serde(default)]
    pub description: String,
    /// 日记日期 YYYY-MM-DD（可选，缺省为上传当天）
    #[serde(default)]
    pub diary_date: String,
    /// 图片宽度 px（可选，登记后画廊 HUD 显示真实分辨率）
    #[serde(default)]
    pub width: i32,
    /// 图片高度 px（可选）
    #[serde(default)]
    pub height: i32,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct ListPhotoDiariesInput {
    /// 是否包含已下架(hidden)/已删除(deleted)记录（可选，默认 false 仅返回已上架记录）
    #[serde(default)]
    pub include_hidden: bool,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct UpdatePhotoDiaryInput {
    /// 照片记录 id（必填，可用 list_photo_diaries 获取）
    pub id: i64,
    /// 新日记标题（可选；未传不修改，传空串清空标题）
    #[serde(default)]
    pub title: Option<String>,
    /// 新日记正文（可选；未传不修改，传空串清空正文）
    #[serde(default)]
    pub description: Option<String>,
    /// 日记日期 YYYY-MM-DD（可选；未传不修改，传空串清空日期）
    #[serde(default)]
    pub diary_date: Option<String>,
    /// 展示排序权重（可选，数字小的排在前面）
    #[serde(default)]
    pub sort_order: Option<i32>,
    /// 状态（可选）：active=上架（默认）| hidden=下架（画廊不显示但未删除）
    #[serde(default)]
    pub status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
pub struct DeletePhotoDiaryInput {
    /// 照片记录 id（必填）
    pub id: i64,
}

// ─── 辅助函数 ───────────────────────────────────────────────────────────────

/// 文本返回（与 DocServer 的 text_result 相同约定：纯 String，不带 Json 包装）
fn text_result(content: impl Into<String>) -> String {
    content.into()
}

fn str_field(v: &Value, key: &str) -> String {
    v[key].as_str().unwrap_or("").to_string()
}

fn num_field(v: &Value, key: &str) -> i64 {
    v[key].as_i64().unwrap_or(0)
}

/// 日记标题展示值：空标题回退文件名，再回退占位符
fn display_title(v: &Value) -> String {
    let title = str_field(v, "title");
    if title.is_empty() {
        let filename = str_field(v, "filename");
        if filename.is_empty() {
            "(无标题)".to_string()
        } else {
            filename
        }
    } else {
        title
    }
}

/// 日记记录摘要行（列表用）
fn diary_line(i: usize, d: &Value) -> String {
    let mut line = format!(
        "[{}] id={} | {} | 日期={} | 状态={} | 来源={} | {}×{}",
        i + 1,
        num_field(d, "id"),
        display_title(d),
        d["diary_date"].as_str().unwrap_or("-"),
        str_field(d, "status"),
        str_field(d, "source"),
        num_field(d, "width"),
        num_field(d, "height"),
    );
    let desc = str_field(d, "description");
    if !desc.is_empty() {
        let end = desc.char_indices().nth(80).map(|(idx, _)| idx).unwrap_or(desc.len());
        line.push_str(&format!("\n    正文: {}{}", &desc[..end], if desc.len() > end { "…" } else { "" }));
    }
    line
}

// ─── PhotoServer ───────────────────────────────────────────────────────────

#[derive(Clone)]
pub struct PhotoServer {
    tool_router: ToolRouter<Self>,
    client: BackendClient,
}

#[tool_router]
impl PhotoServer {
    pub fn new(client: BackendClient) -> Self {
        Self {
            tool_router: Self::tool_router(),
            client,
        }
    }

    /// 上传一张图片并写一篇照片日记。图片以 base64 编码随参数传输，
    /// 后端直传 COS 后入库，画廊（/gallery/cyberpunk）即刻可见。
    #[tool(description = "上传一张图片并写入一篇「照片日记」。必填：filename(原始文件名)、content_type(仅允许 image/jpeg|image/png|image/webp|image/gif)、data_base64(图片二进制的 base64 编码，纯 base64 不带 data: 前缀，单图上限 30MB)。\
    可选：title(日记标题)、description(日记正文，用户点击画廊卡片打开时展示的画面文案)、diary_date(日记日期 YYYY-MM-DD，缺省为当天)、width/height(像素尺寸，建议提供)。\
    上传成功后图片存入腾讯云 COS，记录立即可见于画廊 /gallery/cyberpunk，并登记来源为 mcp。返回记录 id 与图片公网 URL。")]
    async fn upload_photo_diary(
        &self,
        Parameters(input): Parameters<UploadPhotoDiaryInput>,
    ) -> Result<String, String> {
        let mut payload = serde_json::json!({
            "filename": input.filename,
            "content_type": input.content_type,
            "data_base64": input.data_base64,
        });
        if !input.title.trim().is_empty() {
            payload["title"] = Value::String(input.title.trim().to_string());
        }
        if !input.description.trim().is_empty() {
            payload["description"] = Value::String(input.description.trim().to_string());
        }
        if !input.diary_date.trim().is_empty() {
            payload["diary_date"] = Value::String(input.diary_date.trim().to_string());
        }
        if input.width > 0 {
            payload["width"] = Value::from(input.width);
        }
        if input.height > 0 {
            payload["height"] = Value::from(input.height);
        }

        match self.client.post("/api/photos/upload", payload).await {
            Err(e) => Ok(text_result(format!("上传照片日记失败: {}", e))),
            Ok(v) => Ok(text_result(format!(
                "照片日记上传成功。\n- id: {}\n- 标题: {}\n- 日记日期: {}\n- 图片URL: {}\n- 尺寸: {}×{}\n- 大小: {} bytes\n\n画廊将按日记日期与排序权重展示该记录，点击卡片可查看画面与日记正文。",
                num_field(&v, "id"),
                display_title(&v),
                v["diary_date"].as_str().unwrap_or("(当天)"),
                str_field(&v, "cos_url"),
                num_field(&v, "width"),
                num_field(&v, "height"),
                num_field(&v, "size_bytes"),
            ))),
        }
    }

    /// 列出照片日记（默认仅已上架）。
    #[tool(description = "列出照片日记记录（不含图片二进制）。默认仅返回已上架(active)记录；传 include_hidden=true 可包含已下架(hidden)与已删除(deleted)的记录。\
    返回每条记录的 id、标题、日记日期、状态、来源(manual/mcp)、分辨率、大小与正文摘要。id 用于 update_photo_diary / delete_photo_diary。")]
    async fn list_photo_diaries(
        &self,
        Parameters(input): Parameters<ListPhotoDiariesInput>,
    ) -> Result<String, String> {
        let path = if input.include_hidden {
            "/api/photos?all=true"
        } else {
            "/api/photos"
        };
        match self.client.get(path, vec![]).await {
            Err(e) => Ok(text_result(format!("获取照片日记列表失败: {}", e))),
            Ok(v) => {
                let photos = v.as_array().cloned().unwrap_or_default();
                if photos.is_empty() {
                    return Ok(text_result("暂无照片日记记录。".to_string()));
                }
                let lines: Vec<String> =
                    photos.iter().enumerate().map(|(i, d)| diary_line(i, d)).collect();
                Ok(text_result(format!(
                    "照片日记共 {} 条:\n{}",
                    photos.len(),
                    lines.join("\n")
                )))
            }
        }
    }

    /// 更新照片日记的文案元数据（只更新传入的字段）。
    #[tool(description = "更新一篇照片日记的文案元数据。只需传入要修改的字段：title(日记标题)、description(日记正文)、diary_date(日记日期 YYYY-MM-DD)、sort_order(排序权重，数字小的靠前)、status(active=上架|hidden=下架)。\
    未传的字段保持不变；字段传空字符串表示清空该项。注意：删除请用 delete_photo_diary，不要把 status 设为 deleted。返回更新后的完整记录。")]
    async fn update_photo_diary(
        &self,
        Parameters(input): Parameters<UpdatePhotoDiaryInput>,
    ) -> Result<String, String> {
        if let Some(status) = input.status.as_deref() {
            if !matches!(status, "active" | "hidden" | "deleted") {
                return Ok(text_result(
                    "更新失败: status 仅允许 active（上架）或 hidden（下架）；如需删除请用 delete_photo_diary。",
                ));
            }
        }

        let mut body = serde_json::Map::new();
        if let Some(t) = &input.title {
            body.insert("title".to_string(), Value::String(t.clone()));
        }
        if let Some(d) = &input.description {
            body.insert("description".to_string(), Value::String(d.clone()));
        }
        if let Some(dd) = &input.diary_date {
            body.insert("diary_date".to_string(), Value::String(dd.clone()));
        }
        if let Some(s) = input.sort_order {
            body.insert("sort_order".to_string(), Value::from(s));
        }
        if let Some(st) = &input.status {
            body.insert("status".to_string(), Value::String(st.clone()));
        }
        if body.is_empty() {
            return Ok(text_result(
                "更新失败: 未提供任何要更新的字段。请至少传入 title/description/diary_date/sort_order/status 中的一项。",
            ));
        }

        let path = format!("/api/photos/{}", input.id);
        match self.client.put(&path, Value::Object(body)).await {
            Err(e) => Ok(text_result(format!("更新照片日记失败: {}", e))),
            Ok(v) => Ok(text_result(format!(
                "照片日记更新成功。\n- id: {}\n- 标题: {}\n- 日记日期: {}\n- 状态: {}",
                num_field(&v, "id"),
                display_title(&v),
                v["diary_date"].as_str().unwrap_or("-"),
                str_field(&v, "status"),
            ))),
        }
    }

    /// 软删一篇照片日记（COS 对象保留，可通过 update 恢复）。
    #[tool(description = "软删除一篇照片日记（画廊不再展示）。需要提供 id。COS 中的图片对象会保留，\
    记录可通过 update_photo_diary 传 status=active 恢复展示。")]
    async fn delete_photo_diary(
        &self,
        Parameters(input): Parameters<DeletePhotoDiaryInput>,
    ) -> Result<String, String> {
        let path = format!("/api/photos/{}", input.id);
        match self.client.delete(&path, vec![]).await {
            Err(e) => Ok(text_result(format!("删除照片日记失败: {}", e))),
            Ok(v) => Ok(text_result(format!(
                "照片日记已软删除（COS 对象保留）。\n- id: {}",
                num_field(&v, "id")
            ))),
        }
    }
}

// ─── ServerHandler 实现 ───────────────────────────────────────────────────────

#[rmcp::tool_handler]
impl ServerHandler for PhotoServer {
    fn get_info(&self) -> ServerInfo {
        let mut s = ServerInfo::new(ServerCapabilities::builder().enable_tools().build());
        s.server_info = Implementation::new("ranxin-view-mcp-photo", env!("CARGO_PKG_VERSION"));
        s.instructions = Some(
            "照片日记管理 MCP 服务器（ranxin-view cyberpunk 画廊）。提供图片上传 + 日记文案写入、列表、元数据更新与软删能力。\n\
             - 上传时图片必须以 base64 编码放入 data_base64，content_type 仅允许 image/jpeg|image/png|image/webp|image/gif。\n\
             - description 是用户在画廊点击卡片打开时看到的日记正文，建议用第一人称写一段有画面感的短文。\n\
             - 删除是软删除（COS 保留）；下架用 status=hidden，重新上架用 status=active。"
                .to_string(),
        );
        s
    }
}
