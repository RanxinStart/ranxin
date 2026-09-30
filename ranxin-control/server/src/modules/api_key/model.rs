use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

/// API Key 实体（仅存哈希与前缀，不落库明文）
#[derive(Debug, Clone, FromRow, Serialize)]
pub struct ApiKey {
    pub id: i64,
    /// bcrypt 哈希后的完整 key（不可逆）
    pub key_hash: String,
    /// 明文 key 的前 8 位，用于展示与识别
    pub key_prefix: String,
    /// 客户端名称
    pub client_name: String,
    /// 是否已吊销
    pub is_revoked: bool,
    pub created_at: DateTime<Utc>,
    /// 创建者用户 ID
    pub created_by: Option<i64>,
}

/// 创建 API Key 请求
#[derive(Debug, Deserialize)]
pub struct CreateApiKeyRequest {
    /// 客户端名称
    pub client_name: String,
}

/// API Key 摘要（不含 hash，供列表展示）
#[derive(Debug, Serialize)]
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
}

/// API Key 校验结果
#[derive(Debug, Serialize)]
pub struct VerifyResult {
    pub valid: bool,
    pub client_name: String,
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