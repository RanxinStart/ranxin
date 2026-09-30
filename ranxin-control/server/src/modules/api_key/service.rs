use chrono::{DateTime, Utc};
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
    let rows: Vec<(i64, String, String, bool, DateTime<Utc>, Option<DateTime<Utc>>, Option<String>)> =
        sqlx::query_as(
            "SELECT id, key_prefix, client_name, is_revoked, created_at, last_used_at, last_used_ip \
             FROM api_keys WHERE kind = 'client' ORDER BY created_at DESC",
        )
        .fetch_all(pool)
        .await?;

    Ok(rows
        .into_iter()
        .map(
            |(id, key_prefix, client_name, is_revoked, created_at, last_used_at, last_used_ip)| {
                ApiKeySummary {
                    id,
                    key_prefix,
                    client_name,
                    is_revoked,
                    created_at,
                    last_used_at,
                    last_used_ip,
                }
            },
        )
        .collect())
}

/// 吊销 API Key（逻辑删除，置 is_revoked = true）
pub async fn revoke_api_key(pool: &PgPool, id: i64) -> AppResult<()> {
    let result = sqlx::query("UPDATE api_keys SET is_revoked = true WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("API Key {} 不存在", id)));
    }
    Ok(())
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
) -> AppResult<CreateResult> {
    let api_key = generate_api_key();
    let key_hash = bcrypt::hash(&api_key, bcrypt::DEFAULT_COST)
        .map_err(|e| AppError::Internal(format!("bcrypt 哈希失败: {}", e)))?;
    let key_prefix: String = api_key.chars().take(8).collect();
    let key_encrypted: Option<String> = match aes_key {
        Some(k) => Some(crate::crypto::encrypt(k, &api_key)?),
        None => None,
    };

    let existing: Option<i64> =
        sqlx::query_scalar("SELECT id FROM api_keys WHERE kind = 'root' ORDER BY id LIMIT 1")
            .fetch_optional(pool)
            .await?;

    let id = match existing {
        Some(id) => {
            sqlx::query(
                "UPDATE api_keys SET key_hash = $2, key_prefix = $3, key_encrypted = $4, \
                 is_revoked = false, created_by = $5, created_at = NOW(), \
                 last_used_at = NULL, last_used_ip = NULL \
                 WHERE id = $1",
            )
            .bind(id)
            .bind(&key_hash)
            .bind(&key_prefix)
            .bind(&key_encrypted)
            .bind(created_by)
            .execute(pool)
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
            .fetch_one(pool)
            .await?
        }
    };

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
    use subtle::ConstantTimeEq;

    let rows: Vec<(i64, String, String, Option<String>)> = sqlx::query_as(
        "SELECT id, key_hash, client_name, key_encrypted \
         FROM api_keys WHERE is_revoked = false",
    )
    .fetch_all(pool)
    .await?;

    let mut hit: Option<String> = None;
    for (id, key_hash, client_name, key_encrypted) in rows {
        let matched = match (&key_encrypted, aes_key) {
            // 快路径：AES 解密 + 恒定时间比较
            (Some(enc), Some(key)) => match crate::crypto::decrypt(key, enc) {
                Ok(decrypted) => {
                    decrypted.as_bytes().ct_eq(api_key.as_bytes()).into()
                }
                // 密钥轮换/数据损坏导致解密失败：回退 bcrypt 路径
                Err(e) => {
                    tracing::warn!("API Key {} 解密失败，回退 bcrypt 验证: {}", id, e);
                    bcrypt::verify(api_key, &key_hash).unwrap_or(false)
                }
            },
            // 兼容存量 Key（无加密存档）
            _ => bcrypt::verify(api_key, &key_hash).unwrap_or(false),
        };
        if matched {
            if let Err(e) = touch_last_used(pool, id, client_ip).await {
                tracing::warn!("记录 API Key {} 最后使用信息失败: {}", id, e);
            }
            hit = Some(client_name);
            break;
        }
    }

    Ok(match hit {
        Some(client_name) => VerifyResult { valid: true, client_name },
        None => VerifyResult { valid: false, client_name: String::new() },
    })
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