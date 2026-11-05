use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;

/// 校验问题级别。序列化为小写，与规格和前端保持一致。
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

/// 单条校验诊断。可携带关联 Output 信息，便于前端定位。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Issue {
    pub severity: Severity,
    pub code: String,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub column: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_id: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pointer: Option<String>,
}

impl Issue {
    pub fn error(code: &str, message: impl Into<String>) -> Self {
        Self {
            severity: Severity::Error,
            code: code.to_string(),
            message: message.into(),
            line: None,
            column: None,
            output_id: None,
            output_name: None,
            pointer: None,
        }
    }

    pub fn warning(code: &str, message: impl Into<String>) -> Self {
        Self {
            severity: Severity::Warning,
            ..Self::error(code, message)
        }
    }

    pub fn with_location(mut self, line: Option<u32>, column: Option<u32>) -> Self {
        self.line = line;
        self.column = column;
        self
    }

    pub fn is_error(&self) -> bool {
        self.severity == Severity::Error
    }
}

/// 结构树节点。Pointer 由后端生成，前端不需要自行转义。
#[derive(Debug, Clone, Serialize)]
#[allow(dead_code)]
pub struct TreeNode {
    pub name: String,
    pub pointer: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preview: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<TreeNode>,
}

#[derive(Debug, Clone, FromRow)]
pub struct ConfigRow {
    pub id: i64,
    pub name: String,
    pub extension: String,
    pub head_revision_id: Option<i64>,
    pub active_revision_id: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct ConfigSummaryRow {
    pub id: i64,
    pub name: String,
    pub extension: String,
    pub head_revision_id: Option<i64>,
    pub active_revision_id: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub output_count: i64,
    pub head_valid: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ConfigSummary {
    pub id: i64,
    pub name: String,
    pub extension: String,
    pub head_revision_id: Option<i64>,
    pub active_revision_id: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub output_count: i64,
    /// synced | draft | inactive
    pub status: String,
    pub head_valid: Option<bool>,
}

impl From<ConfigSummaryRow> for ConfigSummary {
    fn from(row: ConfigSummaryRow) -> Self {
        let status = if row.active_revision_id.is_none() {
            "inactive"
        } else if row.head_revision_id == row.active_revision_id {
            "synced"
        } else {
            "draft"
        };
        Self {
            id: row.id,
            name: row.name,
            extension: row.extension,
            head_revision_id: row.head_revision_id,
            active_revision_id: row.active_revision_id,
            created_at: row.created_at,
            updated_at: row.updated_at,
            output_count: row.output_count,
            status: status.to_string(),
            head_valid: row.head_valid,
        }
    }
}

#[derive(Debug, Clone, FromRow)]
pub struct RevisionRow {
    pub id: i64,
    pub revision_no: i32,
    pub content: String,
    pub is_valid: bool,
    pub issues: Value,
    pub note: String,
    pub created_at: DateTime<Utc>,
}

impl RevisionRow {
    pub fn issue_list(&self) -> Vec<Issue> {
        serde_json::from_value(self.issues.clone()).unwrap_or_default()
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct RevisionSummary {
    pub id: i64,
    pub revision_no: i32,
    pub is_valid: bool,
    pub is_head: bool,
    pub is_active: bool,
    pub note: String,
    pub created_at: DateTime<Utc>,
    pub issues: Vec<Issue>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RevisionDetail {
    #[serde(flatten)]
    pub summary: RevisionSummary,
    pub content: String,
}

#[derive(Debug, Clone, FromRow)]
pub struct OutputRow {
    pub id: i64,
    pub config_id: i64,
    pub name: String,
    pub pointer: Option<String>,
    pub include_key: bool,
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, FromRow)]
pub struct TokenRow {
    pub id: i64,
    pub output_id: i64,
    pub token_ciphertext: Vec<u8>,
    pub label: String,
    pub expires_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

impl TokenRow {
    pub fn active(&self) -> bool {
        self.revoked_at.is_none()
            && self
                .expires_at
                .map(|expires| expires > Utc::now())
                .unwrap_or(true)
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct TokenView {
    pub id: i64,
    pub output_id: i64,
    pub label: String,
    pub expires_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub active: bool,
    /// 管理端可按需解密复制；前端默认遮罩展示。
    pub token: Option<String>,
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct OutputView {
    pub id: i64,
    pub config_id: i64,
    pub name: String,
    pub pointer: Option<String>,
    pub include_key: bool,
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub tokens: Vec<TokenView>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ConfigDetail {
    pub id: i64,
    pub name: String,
    pub extension: String,
    pub head_revision_id: Option<i64>,
    pub active_revision_id: Option<i64>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub output_count: i64,
    pub status: String,
    pub head_valid: Option<bool>,
    pub head: Option<RevisionDetail>,
    pub active: Option<RevisionSummary>,
    pub outputs: Vec<OutputView>,
    pub tree: Option<TreeNode>,
}

#[derive(Debug, Deserialize)]
pub struct CreateConfigReq {
    pub name: String,
    pub extension: String,
    #[serde(default)]
    pub content: Option<String>,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateConfigReq {
    pub name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SaveContentReq {
    pub content: String,
    /// 首次保存传 null；后续必须等于当前 head，用于并发保护。
    #[serde(default)]
    pub expected_head_revision_id: Option<i64>,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Deserialize)]
pub struct ValidateContentReq {
    pub content: String,
}

#[derive(Debug, Deserialize)]
pub struct RestoreReq {
    pub revision_id: i64,
    #[serde(default)]
    pub expected_head_revision_id: Option<i64>,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Deserialize)]
pub struct DiffQuery {
    pub from: i64,
    pub to: i64,
}

#[derive(Debug, Serialize)]
pub struct SaveResult {
    pub revision_id: i64,
    pub revision_no: i32,
    pub head_revision_id: Option<i64>,
    pub active_revision_id: Option<i64>,
    pub activated: bool,
    pub issues: Vec<Issue>,
}

#[derive(Debug, Serialize)]
pub struct ValidateResult {
    pub valid: bool,
    pub issues: Vec<Issue>,
    pub tree: Option<TreeNode>,
    pub head_revision_id: Option<i64>,
    pub active_revision_id: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct CreateOutputReq {
    pub name: String,
    #[serde(default)]
    pub pointer: Option<String>,
    #[serde(default)]
    pub include_key: bool,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

/// 支持 PATCH 中区分“字段缺失”和“显式 null”。
fn double_option<'de, D, T>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    D: serde::Deserializer<'de>,
    T: Deserialize<'de>,
{
    Ok(Some(Option::deserialize(deserializer)?))
}

#[derive(Debug, Deserialize)]
pub struct UpdateOutputReq {
    pub name: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub pointer: Option<Option<String>>,
    pub include_key: Option<bool>,
    pub enabled: Option<bool>,
}

#[derive(Debug, Deserialize, Default)]
pub struct PreviewReq {
    pub revision_id: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct CreateTokenReq {
    #[serde(default)]
    pub label: String,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct PreviewResult {
    pub content: String,
    pub content_type: String,
}

#[derive(Debug, Serialize)]
pub struct FormatInfo {
    pub extension: &'static str,
    pub label: &'static str,
    pub capabilities: Vec<&'static str>,
}
