use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// 创建 API Key 请求
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateApiKeyRequest {
    /// 客户端名称
    pub client_name: String,
    #[serde(default = "scoped_mode")]
    pub policy_mode: String,
    #[serde(default)]
    pub grants: Vec<KeyGrant>,
    pub expires_at: Option<DateTime<Utc>>,
}
fn scoped_mode() -> String {
    "scoped".into()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct KeyGrant {
    pub resource: String,
    #[serde(default)]
    pub target: String,
    pub scopes: Vec<String>,
}

/// API Key 摘要（不含 hash，供列表展示）
#[derive(Debug, Serialize, FromRow)]
pub struct ApiKeySummary {
    pub id: i64,
    pub key_prefix: String,
    pub client_name: String,
    pub is_revoked: bool,
    pub created_at: DateTime<Utc>,
    /// 最近一次 verify 成功时间（未使用过为 null）
    pub last_used_at: Option<DateTime<Utc>>,
    /// 最近一次 verify 成功的来源 IP（尽力透传，可能为内网容器 IP）
    pub last_used_ip: Option<String>,
    pub policy_mode: String,
    pub grants: serde_json::Value,
    pub expires_at: Option<DateTime<Utc>>,
    pub subject_user_id: Option<i32>,
    pub revision: i64,
}

/// API Key 校验结果
#[derive(Debug, Serialize)]
pub struct VerifyResult {
    pub valid: bool,
    pub client_name: String,
    pub key_id: Option<i64>,
    pub kind: String,
    pub policy_mode: String,
    pub grants: serde_json::Value,
    pub subject_user_id: Option<i32>,
    pub revision: i64,
}

/// 创建 API Key 结果（唯一一次返回明文 api_key）
#[derive(Debug, Serialize)]
pub struct CreateResult {
    pub id: i64,
    pub key_prefix: String,
    pub client_name: String,
    /// 明文 key，仅此一次返回，请调用方妥善保存
    pub api_key: String,
}

/// 内部 Root Key 信息（不含 hash/明文，供独立卡片展示）
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct RootKeyInfo {
    pub id: i64,
    pub key_prefix: String,
    pub client_name: String,
    pub is_revoked: bool,
    pub created_at: DateTime<Utc>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub last_used_ip: Option<String>,
}
