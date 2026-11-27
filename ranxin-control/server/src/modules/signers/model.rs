use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

/// 签名者完整记录，仅管理接口返回。
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Signer {
    pub id: i32,
    pub principal: String,
    pub display_name: Option<String>,
    pub public_key: String,
    pub user_id: i32,
    pub enabled: bool,
    pub expires_at: Option<DateTime<Utc>>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

/// 下发给 ranxin-skill 的最小字段集合。
/// `can_write` 由 Control 按当前用户角色计算，避免技能库自行解释角色。
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct AllowedSigner {
    pub principal: String,
    pub public_key: String,
    pub user_id: i32,
    pub expires_at: Option<DateTime<Utc>>,
    pub can_write: bool,
}

#[derive(Debug, Deserialize)]
pub struct CreateRequest {
    pub principal: String,
    #[serde(default)]
    pub display_name: Option<String>,
    pub public_key: String,
    pub user_id: i32,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRequest {
    pub enabled: Option<bool>,
    #[serde(default)]
    pub display_name: Option<String>,
    pub expires_at: Option<DateTime<Utc>>,
    /// 显式清除到期时间；缺省时保留原值。
    #[serde(default)]
    pub clear_expires: bool,
}

#[derive(Debug, Deserialize)]
pub struct TouchRequest {
    pub principal: String,
}

/// 客户端自注册的临时请求。公钥在 5 分钟有效期过后被清空，行保留作审计。
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct SignerRequest {
    pub keyid: Uuid,
    pub principal: String,
    pub public_key: Option<String>,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub device: Option<Value>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub claimed_at: Option<DateTime<Utc>>,
    pub claimed_by: Option<i32>,
    pub signer_id: Option<i32>,
}

#[derive(Debug, Deserialize)]
pub struct RegisterRequest {
    pub public_key: String,
    #[serde(default)]
    pub device: Option<Value>,
}

#[derive(Debug, Serialize)]
pub struct RegisterResponse {
    pub keyid: Uuid,
    pub principal: String,
    pub claim_url: String,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct ClaimInfo {
    #[serde(flatten)]
    pub request: SignerRequest,
    pub claimed_by_me: bool,
    pub signer_enabled: Option<bool>,
}
