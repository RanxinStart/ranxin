use super::{
    model::{CreateApiKeyRequest, CreateResult},
    service,
};
use crate::{
    error::{AppError, AppResult},
    extractors::AuditContext,
    state::AppState,
};
use chrono::{Duration, Utc};
use serde_json::json;
use sqlx::PgPool;

pub async fn create(
    state: &AppState,
    mut req: CreateApiKeyRequest,
    uid: i32,
    ctx: &AuditContext,
) -> AppResult<CreateResult> {
    req.client_name = req.client_name.trim().to_owned();
    if req.client_name.is_empty()
        || req.client_name.chars().count() > 100
        || req.policy_mode != "scoped"
        || req.grants.is_empty()
        || req.grants.len() > 32
    {
        return Err(AppError::BadRequest(
            "新客户端 Key 必须有名称和明确的服务 / scope 授权".into(),
        ));
    }
    for grant in &mut req.grants {
        grant.target = grant.target.trim().to_ascii_lowercase();
        if grant.target.len() > 64
            || !grant
                .target
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"-_".contains(&c))
        {
            return Err(AppError::BadRequest("target 无效".into()));
        }
        grant.scopes.sort();
        grant.scopes.dedup();
        let resource =
            crate::modules::oauth::service::resolve_resource(state, &grant.resource).await?;
        crate::modules::oauth::service::validate_scopes(
            &resource,
            &grant.scopes.join(" "),
            "super_admin",
        )?;
    }
    let expires = req
        .expires_at
        .unwrap_or_else(|| Utc::now() + Duration::days(30));
    if expires <= Utc::now() || expires > Utc::now() + Duration::days(366) {
        return Err(AppError::BadRequest("有效期须在未来一年内".into()));
    }
    let plain = service::generate_api_key();
    let hashed = bcrypt::hash(&plain, bcrypt::DEFAULT_COST)
        .map_err(|_| AppError::Internal("Key 生成失败".into()))?;
    let encrypted = state
        .config
        .aes_key
        .as_ref()
        .map(|aes| crate::crypto::encrypt(aes, &plain))
        .transpose()?;
    let prefix: String = plain.chars().take(8).collect();
    let mut tx = state.pool.begin().await?;
    let id:i64=sqlx::query_scalar("INSERT INTO api_keys(key_hash,key_prefix,client_name,created_by,key_encrypted,policy_mode,grants,expires_at,subject_user_id) VALUES($1,$2,$3,$4,$5,'scoped',$6,$7,$4) RETURNING id")
        .bind(hashed).bind(&prefix).bind(&req.client_name).bind(uid).bind(encrypted).bind(json!(req.grants)).bind(expires).fetch_one(&mut *tx).await?;
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,after_state,operator,ip_address,success) VALUES('api_key.create','api_key',$1,$2,$3,$4,true)")
        .bind(id.to_string()).bind(json!({"client_name":req.client_name,"grants":req.grants,"expires_at":expires})).bind(&ctx.operator).bind(&ctx.ip_address).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(CreateResult {
        id,
        key_prefix: prefix,
        client_name: req.client_name,
        api_key: plain,
    })
}
pub async fn revoke(pool: &PgPool, id: i64, ctx: &AuditContext) -> AppResult<()> {
    let mut tx = pool.begin().await?;
    let changed = sqlx::query(
        "UPDATE api_keys SET is_revoked=true,revision=revision+1 WHERE id=$1 AND kind='client'",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    if changed.rows_affected() == 0 {
        return Err(AppError::NotFound("客户端 Key 不存在".into()));
    }
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,ip_address,success) VALUES('api_key.revoke','api_key',$1,$2,$3,true)")
        .bind(id.to_string()).bind(&ctx.operator).bind(&ctx.ip_address).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(())
}
pub async fn rotate(state: &AppState, id: i64, ctx: &AuditContext) -> AppResult<CreateResult> {
    let mut tx = state.pool.begin().await?;
    let before:Option<(String,String,serde_json::Value,Option<chrono::DateTime<Utc>>,Option<i32>,Option<i64>)>=sqlx::query_as("SELECT client_name,policy_mode,grants,expires_at,subject_user_id,created_by FROM api_keys WHERE id=$1 AND kind='client' AND NOT is_revoked AND (expires_at IS NULL OR expires_at>NOW()) FOR UPDATE")
        .bind(id).fetch_optional(&mut *tx).await?;
    let Some((name, mode, grants, expires, subject, creator)) = before else {
        return Err(AppError::NotFound("有效客户端 Key 不存在".into()));
    };
    let plain = service::generate_api_key();
    let prefix: String = plain.chars().take(8).collect();
    let hashed = bcrypt::hash(&plain, bcrypt::DEFAULT_COST)
        .map_err(|_| AppError::Internal("轮换失败".into()))?;
    let encrypted = state
        .config
        .aes_key
        .as_ref()
        .map(|aes| crate::crypto::encrypt(aes, &plain))
        .transpose()?;
    let new_id:i64=sqlx::query_scalar("INSERT INTO api_keys(key_hash,key_prefix,client_name,created_by,key_encrypted,policy_mode,grants,expires_at,subject_user_id,rotated_from) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id")
        .bind(hashed).bind(&prefix).bind(&name).bind(creator).bind(encrypted).bind(mode).bind(grants).bind(expires).bind(subject).bind(id).fetch_one(&mut *tx).await?;
    sqlx::query("UPDATE api_keys SET is_revoked=true,revision=revision+1 WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,after_state,operator,ip_address,success) VALUES('api_key.rotate','api_key',$1,$2,$3,$4,true)")
        .bind(id.to_string()).bind(json!({"replacement_id":new_id})).bind(&ctx.operator).bind(&ctx.ip_address).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(CreateResult {
        id: new_id,
        key_prefix: prefix,
        client_name: name,
        api_key: plain,
    })
}
