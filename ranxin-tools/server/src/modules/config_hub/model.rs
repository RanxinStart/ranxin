use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;

/// 配置片段（可复用的配置块）
#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Snippet {
    pub id: i64,
    pub kind: String,
    pub name: String,
    pub description: String,
    pub content: String,
    pub tags: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateSnippetReq {
    pub kind: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub content: String,
    #[serde(default)]
    pub tags: Vec<String>,
    /// 用户显式确认忽略敏感字段检测
    #[serde(default)]
    pub allow_sensitive: bool,
}

#[derive(Debug, Deserialize)]
pub struct UpdateSnippetReq {
    pub kind: Option<String>,
    pub name: Option<String>,
    pub description: Option<String>,
    pub content: Option<String>,
    pub tags: Option<Vec<String>>,
    #[serde(default)]
    pub allow_sensitive: bool,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Serialize, FromRow)]
pub struct SnippetVersion {
    pub id: i64,
    pub snippet_id: i64,
    pub content: String,
    pub note: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct RollbackReq {
    pub version_id: i64,
    #[serde(default)]
    pub note: String,
}

/// 配置（由片段与规则顺序组装）
#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Profile {
    pub id: i64,
    pub name: String,
    pub format: String,
    pub layout: Value,
    pub variables: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateProfileReq {
    pub name: String,
    #[serde(default = "default_format")]
    pub format: String,
    pub layout: Value,
    #[serde(default)]
    pub variables: Value,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProfileReq {
    pub name: Option<String>,
    pub format: Option<String>,
    pub layout: Option<Value>,
    pub variables: Option<Value>,
    #[serde(default)]
    pub note: String,
}

fn default_format() -> String {
    "clash".into()
}

#[derive(Debug, Serialize, FromRow)]
pub struct ProfileVersion {
    pub id: i64,
    pub profile_id: i64,
    pub layout: Value,
    pub rendered: String,
    pub note: String,
    pub published: bool,
    pub created_at: DateTime<Utc>,
}

/// layout 结构：header → dns → groups → providers → rules
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct Layout {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub header: Option<SnippetRef>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub dns: Option<SnippetRef>,
    #[serde(default)]
    pub groups: Vec<SnippetRef>,
    #[serde(default)]
    pub providers: Vec<String>,
    #[serde(default)]
    pub rules: Vec<RuleItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnippetRef {
    pub snippet: String,
}

/// 规则项：直接写一行规则，或引用规则集 + 策略组
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum RuleItem {
    Line { line: String },
    Ruleset { ruleset: String, policy: String },
}

/// 校验问题
#[derive(Debug, Clone, Serialize)]
pub struct Issue {
    pub severity: Severity,
    pub code: &'static str,
    pub message: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Serialize)]
pub struct RenderResponse {
    pub rendered: String,
}

#[derive(Debug, Serialize)]
pub struct ValidateResponse {
    pub rendered: String,
    pub issues: Vec<Issue>,
}

#[derive(Debug, Deserialize, Default)]
pub struct RenderOverride {
    pub layout: Option<Value>,
    pub variables: Option<Value>,
}

#[derive(Debug, Deserialize)]
pub struct ValidateTextReq {
    #[serde(default = "default_format")]
    pub format: String,
    pub text: String,
    /// 可选：片段 kind（ruleset 片段单独校验）
    pub kind: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ImportReq {
    #[serde(default = "default_format")]
    pub format: String,
    pub text: String,
}

#[derive(Debug, Serialize)]
pub struct ImportResult {
    pub snippets: Vec<ImportSnippet>,
    pub layout: Value,
    pub warnings: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ImportSnippet {
    pub kind: String,
    pub suggested_name: String,
    pub content: String,
}

/// token 数据库行（含哈希，不直接返回给前端）
#[derive(Debug, Clone, FromRow)]
pub struct TokenRow {
    pub id: i64,
    pub token_hash: Vec<u8>,
    pub scope_type: String,
    pub scope_id: i64,
    pub nonce: i64,
    pub label: String,
    pub expires_at: Option<DateTime<Utc>>,
    pub revoked: bool,
    pub last_used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

/// token 对外视图（不含哈希）
#[derive(Debug, Serialize)]
pub struct TokenView {
    pub id: i64,
    pub scope_type: String,
    pub scope_id: i64,
    pub label: String,
    pub expires_at: Option<DateTime<Utc>>,
    pub revoked: bool,
    pub last_used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

impl From<TokenRow> for TokenView {
    fn from(row: TokenRow) -> Self {
        Self {
            id: row.id,
            scope_type: row.scope_type,
            scope_id: row.scope_id,
            label: row.label,
            expires_at: row.expires_at,
            revoked: row.revoked,
            last_used_at: row.last_used_at,
            created_at: row.created_at,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct CreateTokenReq {
    pub scope_type: String,
    pub scope_id: i64,
    #[serde(default)]
    pub label: String,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct CreateTokenResp {
    pub token: String,
    pub entry: TokenView,
}
