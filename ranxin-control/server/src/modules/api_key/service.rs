use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

use crate::error::{AppError, AppResult};

use super::model::{ApiKeySummary, CreateResult, VerifyResult};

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
/// 流程：生成明文 key → bcrypt 哈希存储 → key_prefix 取明文前 8 位 → 返回明文。
///
/// 明文 key 仅在本次响应中返回一次，后续不可再查询。
pub async fn create_api_key(
    pool: &PgPool,
    client_name: &str,
    created_by: Option<i64>,
) -> AppResult<CreateResult> {
    let api_key = generate_api_key();
    let key_hash = bcrypt::hash(&api_key, bcrypt::DEFAULT_COST)
        .map_err(|e| AppError::Internal(format!("bcrypt 哈希失败: {}", e)))?;
    let key_prefix: String = api_key.chars().take(8).collect();

    let id: i64 = sqlx::query_scalar(
        r#"
        INSERT INTO api_keys (key_hash, key_prefix, client_name, created_by)
        VALUES ($1, $2, $3, $4)
        RETURNING id
        "#,
    )
    .bind(&key_hash)
    .bind(&key_prefix)
    .bind(client_name)
    .bind(created_by)
    .fetch_one(pool)
    .await?;

    Ok(CreateResult {
        id,
        key_prefix,
        client_name: client_name.to_string(),
        api_key,
    })
}

/// 查询 API Key 列表（不含 hash，含最后使用信息）
pub async fn list_api_keys(pool: &PgPool) -> AppResult<Vec<ApiKeySummary>> {
    let rows: Vec<(i64, String, String, bool, DateTime<Utc>, Option<DateTime<Utc>>, Option<String>)> =
        sqlx::query_as(
            "SELECT id, key_prefix, client_name, is_revoked, created_at, last_used_at, last_used_ip \
             FROM api_keys ORDER BY created_at DESC",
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

/// 校验明文 API Key
///
/// 遍历所有未吊销的 api_keys，用 bcrypt::verify 匹配。
/// 命中返回 valid=true + client_name；未命中返回 valid=false（不抛错，便于 MCP 处理）。
///
/// 命中时记录使用留痕（last_used_at = now；last_used_ip 为调用链透传的
/// 客户端 IP，可为空——留痕失败仅打日志，不影响验证结果）。
pub async fn verify_api_key(
    pool: &PgPool,
    api_key: &str,
    client_ip: Option<&str>,
) -> AppResult<VerifyResult> {
    let rows: Vec<(i64, String, String)> = sqlx::query_as(
        "SELECT id, key_hash, client_name FROM api_keys WHERE is_revoked = false",
    )
    .fetch_all(pool)
    .await?;

    for (id, key_hash, client_name) in rows {
        if bcrypt::verify(api_key, &key_hash).unwrap_or(false) {
            if let Err(e) = touch_last_used(pool, id, client_ip).await {
                tracing::warn!("记录 API Key {} 最后使用信息失败: {}", id, e);
            }
            return Ok(VerifyResult {
                valid: true,
                client_name,
            });
        }
    }

    Ok(VerifyResult {
        valid: false,
        client_name: String::new(),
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