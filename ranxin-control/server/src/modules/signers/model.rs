use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

/// 签名者完整记录，仅管理接口返回。
#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct Signer {
    pub id: i32,
    pub principal: String,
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
    pub public_key: String,
    pub user_id: i32,
    pub expires_at: Option<DateTime<Utc>>,
}

/// 由 Control 生成密钥对；私钥只在响应里返回一次，不入库、不写日志。
#[derive(Debug, Deserialize)]
pub struct IssueRequest {
    pub principal: String,
    pub user_id: i32,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct IssuedSigner {
    pub signer: Signer,
    pub private_key: String,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRequest {
    pub enabled: Option<bool>,
    pub expires_at: Option<DateTime<Utc>>,
    /// 显式清除到期时间；缺省时保留原值。
    #[serde(default)]
    pub clear_expires: bool,
}

#[derive(Debug, Deserialize)]
pub struct TouchRequest {
    pub principal: String,
}
