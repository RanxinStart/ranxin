use sqlx::PgPool;
use uuid::Uuid;

use crate::error::{AppError, AppResult};

use super::model::{ApiKeySummary, CreateResult, RootKeyInfo, VerifyResult};

pub const ROOT_CLIENT_NAME: &str = "internal-root";

/// 生成随机 API Key
///
/// 两个 UUID v4 拼接并去掉连字符，得到 64 位十六进制字符串（128 bit 随机熵）。
///
/// # 返回
///
/// 返回明文 key，调用方需负责 bcrypt 哈希后存储。
pub fn generate_api_key() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

/// 创建 API Key
///
/// 流程：生成明文 key → bcrypt 哈希存储（验证用）→ 配置了 `CONTROL_AES_KEY`
/// 时同时存储 AES-256-GCM 加密版（管理端回显用）→ key_prefix 取前 8 位 → 返回明文。
///
/// 明文 key 在创建响应与后续管理端「查看 Key」中均可获取。
#[cfg(test)]
pub async fn create_api_key(
    pool: &PgPool,
    client_name: &str,
    created_by: Option<i64>,
    aes_key: Option<&[u8; 32]>,
) -> AppResult<CreateResult> {
    let api_key = generate_api_key();
    let key_hash = bcrypt::hash(&api_key, bcrypt::DEFAULT_COST)
        .map_err(|e| AppError::Internal(format!("bcrypt 哈希失败: {}", e)))?;
    let key_prefix: String = api_key.chars().take(8).collect();
    let key_encrypted: Option<String> = match aes_key {
        Some(k) => Some(crate::crypto::encrypt(k, &api_key)?),
        None => None,
    };

    let id: i64 = sqlx::query_scalar(
        r#"
        INSERT INTO api_keys (key_hash, key_prefix, client_name, created_by, key_encrypted)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id
        "#,
    )
    .bind(&key_hash)
    .bind(&key_prefix)
    .bind(client_name)
    .bind(created_by)
    .bind(&key_encrypted)
    .fetch_one(pool)
    .await?;

    Ok(CreateResult {
        id,
        key_prefix,
        client_name: client_name.to_string(),
        api_key,
    })
}

/// 回显 API Key 明文（仅 super_admin 路径调用）
///
/// 存量 Key（可回显功能上线前创建，key_encrypted 为 NULL）返回 Err 提示重建。
pub async fn reveal_api_key(
    pool: &PgPool,
    id: i64,
    aes_key: Option<&[u8; 32]>,
) -> AppResult<String> {
    let Some(aes_key) = aes_key else {
        return Err(AppError::BadRequest(
            "CONTROL_AES_KEY 未配置，无法回显 API Key，请先在 control/.env 配置".into(),
        ));
    };
    let encrypted: Option<String> =
        sqlx::query_scalar("SELECT key_encrypted FROM api_keys WHERE id = $1")
            .bind(id)
            .fetch_optional(pool)
            .await?
            .ok_or_else(|| AppError::NotFound(format!("API Key {} 不存在", id)))?;

    let Some(encrypted) = encrypted else {
        return Err(AppError::BadRequest(
            "该 API Key 创建于可回显功能上线前（无加密存档），无法回显，请吊销后重建".into(),
        ));
    };
    crate::crypto::decrypt(aes_key, &encrypted)
}

/// 查询 API Key 列表（不含 hash，含最后使用信息；内部 Root Key 不在列表中展示）
pub async fn list_api_keys(pool: &PgPool) -> AppResult<Vec<ApiKeySummary>> {
    Ok(sqlx::query_as("SELECT id,key_prefix,client_name,is_revoked,created_at,last_used_at,last_used_ip,policy_mode,grants,expires_at,subject_user_id,revision FROM api_keys WHERE kind='client' ORDER BY created_at DESC")
        .fetch_all(pool).await?)
}

/// 查询内部 Root Key（不存在时返回 None，由 handler 返回 data: null）
pub async fn get_root_key(pool: &PgPool) -> AppResult<Option<RootKeyInfo>> {
    sqlx::query_as::<_, RootKeyInfo>(
        "SELECT id, key_prefix, client_name, is_revoked, created_at, last_used_at, last_used_ip \
         FROM api_keys WHERE kind = 'root' ORDER BY id LIMIT 1",
    )
    .fetch_optional(pool)
    .await
    .map_err(Into::into)
}

/// 轮换内部 Root Key（原地更新；不存在则创建）
///
/// 旧 key 立即失效：持有旧 key 的容器（mcp-doc / memory-mcp）在更新 .env 并重启前，
/// 其出站校验会失败，新明文仅在本方法返回值中出现一次。
pub async fn rotate_root_key(
    pool: &PgPool,
    created_by: Option<i64>,
    aes_key: Option<&[u8; 32]>,
    ctx: &crate::extractors::AuditContext,
) -> AppResult<CreateResult> {
    let api_key = generate_api_key();
    let key_hash = bcrypt::hash(&api_key, bcrypt::DEFAULT_COST)
        .map_err(|e| AppError::Internal(format!("bcrypt 哈希失败: {}", e)))?;
    let key_prefix: String = api_key.chars().take(8).collect();
    let key_encrypted: Option<String> = match aes_key {
        Some(k) => Some(crate::crypto::encrypt(k, &api_key)?),
        None => None,
    };

    let mut tx = pool.begin().await?;
    let existing: Option<i64> = sqlx::query_scalar(
        "SELECT id FROM api_keys WHERE kind = 'root' ORDER BY id LIMIT 1 FOR UPDATE",
    )
    .fetch_optional(&mut *tx)
    .await?;

    let id = match existing {
        Some(id) => {
            sqlx::query(
                "UPDATE api_keys SET key_hash = $2, key_prefix = $3, key_encrypted = $4, revision=revision+1, \
                 is_revoked = false, created_by = $5, created_at = NOW(), \
                 last_used_at = NULL, last_used_ip = NULL \
                 WHERE id = $1",
            )
            .bind(id)
            .bind(&key_hash)
            .bind(&key_prefix)
            .bind(&key_encrypted)
            .bind(created_by)
            .execute(&mut *tx)
            .await?;
            id
        }
        None => {
            sqlx::query_scalar(
                "INSERT INTO api_keys (key_hash, key_prefix, client_name, created_by, key_encrypted, kind) \
                 VALUES ($1, $2, $3, $4, $5, 'root') RETURNING id",
            )
            .bind(&key_hash)
            .bind(&key_prefix)
            .bind(ROOT_CLIENT_NAME)
            .bind(created_by)
            .bind(&key_encrypted)
            .fetch_one(&mut *tx)
            .await?
        }
    };

    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,after_state,operator,ip_address,success) VALUES('api_key.root.rotate','api_key',$1,$2,$3,$4,true)").bind(id.to_string()).bind(serde_json::json!({"key_prefix":key_prefix})).bind(&ctx.operator).bind(&ctx.ip_address).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(CreateResult {
        id,
        key_prefix,
        client_name: ROOT_CLIENT_NAME.to_string(),
        api_key,
    })
}

/// 校验明文 API Key
///
/// 双路径匹配所有未吊销的 api_keys：
/// 1. `key_encrypted` 非空 → AES 解密后恒定时间比较（快路径，O(n) 无 bcrypt 开销）；
/// 2. 否则回退 `bcrypt::verify`（兼容存量 Key）。
///
/// 命中返回 valid=true + client_name；未命中返回 valid=false（不抛错，便于 MCP 处理）。
/// 命中时记录使用留痕（last_used_at = now；last_used_ip 为调用链透传的
/// 客户端 IP，可为空——留痕失败仅打日志，不影响验证结果）。
pub async fn verify_api_key(
    pool: &PgPool,
    api_key: &str,
    client_ip: Option<&str>,
    aes_key: Option<&[u8; 32]>,
) -> AppResult<VerifyResult> {
    let hit = authenticate_key(pool, api_key, client_ip, aes_key).await?;
    Ok(match hit.filter(|key| key.policy_mode == "legacy") {
        Some(k) => VerifyResult {
            valid: true,
            client_name: k.client_name,
            key_id: Some(k.id),
            kind: k.kind,
            policy_mode: k.policy_mode,
            grants: k.grants,
            subject_user_id: k.subject_user_id,
            revision: k.revision,
        },
        None => VerifyResult {
            valid: false,
            client_name: String::new(),
            key_id: None,
            kind: String::new(),
            policy_mode: String::new(),
            grants: serde_json::json!([]),
            subject_user_id: None,
            revision: 0,
        },
    })
}

#[derive(Clone, sqlx::FromRow)]
pub struct KeyIdentity {
    pub id: i64,
    pub client_name: String,
    pub kind: String,
    pub policy_mode: String,
    pub grants: serde_json::Value,
    pub subject_user_id: Option<i32>,
    pub revision: i64,
    pub role: String,
    pub subject_name: String,
}
#[derive(sqlx::FromRow)]
struct KeyCandidate {
    id: i64,
    key_hash: String,
    key_encrypted: Option<String>,
    client_name: String,
    kind: String,
    policy_mode: String,
    grants: serde_json::Value,
    subject_user_id: Option<i32>,
    revision: i64,
    role: Option<String>,
    username: Option<String>,
    is_active: Option<bool>,
}
pub async fn authenticate_key(
    pool: &PgPool,
    key: &str,
    client_ip: Option<&str>,
    aes_key: Option<&[u8; 32]>,
) -> AppResult<Option<KeyIdentity>> {
    use subtle::ConstantTimeEq;
    if key.len() < 8 || key.len() > 256 {
        return Ok(None);
    }
    let prefix: String = key.chars().take(8).collect();
    let candidates=sqlx::query_as::<_,KeyCandidate>("SELECT k.id,k.key_hash,k.key_encrypted,k.client_name,k.kind,k.policy_mode,k.grants,CASE WHEN k.kind='root' THEN NULL ELSE COALESCE(k.subject_user_id,k.created_by::integer) END AS subject_user_id,k.revision,u.role,u.username,u.is_active FROM api_keys k LEFT JOIN users u ON u.id::bigint=COALESCE(k.subject_user_id::bigint,k.created_by) WHERE k.key_prefix=$1 AND NOT k.is_revoked AND (k.expires_at IS NULL OR k.expires_at>NOW())")
        .bind(prefix).fetch_all(pool).await?;
    for c in candidates {
        if c.kind != "root" && c.subject_user_id.is_some() && c.is_active != Some(true) {
            continue;
        }
        let matched = match (&c.key_encrypted, aes_key) {
            (Some(encrypted), Some(aes)) => match crate::crypto::decrypt(aes, encrypted) {
                Ok(plain) => bool::from(plain.as_bytes().ct_eq(key.as_bytes())),
                Err(_) => bcrypt::verify(key, &c.key_hash).unwrap_or(false),
            },
            _ => bcrypt::verify(key, &c.key_hash).unwrap_or(false),
        };
        if matched {
            touch_last_used(pool, c.id, client_ip).await?;
            return Ok(Some(KeyIdentity {
                id: c.id,
                subject_name: c
                    .username
                    .filter(|_| c.kind != "root")
                    .unwrap_or_else(|| c.client_name.clone()),
                client_name: c.client_name,
                kind: c.kind.clone(),
                policy_mode: c.policy_mode,
                grants: c.grants,
                subject_user_id: c.subject_user_id,
                revision: c.revision,
                role: if c.kind == "root" {
                    "service".into()
                } else {
                    c.role.unwrap_or_else(|| "service".into())
                },
            }));
        }
    }
    Ok(None)
}
impl KeyIdentity {
    pub fn allows(&self, resource: &str, target: &str, scope: &str) -> bool {
        if self.role == "viewer" && !scope.is_empty() && !scope.ends_with(":read") {
            return false;
        }
        if self.policy_mode == "legacy" {
            return true;
        }
        let grants = serde_json::from_value::<Vec<super::model::KeyGrant>>(self.grants.clone())
            .unwrap_or_default();
        grants.iter().any(|g| {
            g.resource == resource
                && g.target == target
                && (scope.is_empty() || g.scopes.iter().any(|s| s == scope))
        })
    }
}

/// 更新 Key 的最后使用时间与来源 IP（幂等；IP 为空时保留上次的值）
async fn touch_last_used(pool: &PgPool, id: i64, client_ip: Option<&str>) -> AppResult<()> {
    sqlx::query(
        "UPDATE api_keys \
         SET last_used_at = NOW(), last_used_ip = COALESCE($2, last_used_ip) \
         WHERE id = $1",
    )
    .bind(id)
    .bind(client_ip)
    .execute(pool)
    .await?;
    Ok(())
}
