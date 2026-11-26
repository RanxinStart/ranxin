use chrono::{DateTime, Utc};
use serde_json::json;
use sqlx::PgPool;

use crate::{
    error::{AppError, AppResult},
    extractors::AuditContext,
    modules::audit::service as audit,
};

use super::model::{AllowedSigner, CreateRequest, Signer, UpdateRequest};

const FIELDS: &str =
    "id, principal, public_key, user_id, enabled, expires_at, last_used_at, created_at";

pub async fn list(pool: &PgPool) -> AppResult<Vec<Signer>> {
    Ok(sqlx::query_as(&format!(
        "SELECT {FIELDS} FROM capability_signers ORDER BY created_at DESC"
    ))
    .fetch_all(pool)
    .await?)
}

/// 公开给 ranxin-skill 的验签目录：只含启用且未过期的条目。
/// `can_write` 跟随用户当前角色，角色降级会在下一次刷新时生效。
pub async fn allowed(pool: &PgPool) -> AppResult<Vec<AllowedSigner>> {
    Ok(sqlx::query_as(
        "SELECT s.principal, s.public_key, s.user_id, s.expires_at,
                (u.role IN ('admin', 'super_admin') AND u.is_active) AS can_write
         FROM capability_signers s JOIN users u ON u.id = s.user_id
         WHERE s.enabled AND (s.expires_at IS NULL OR s.expires_at > NOW())
         ORDER BY s.principal",
    )
    .fetch_all(pool)
    .await?)
}

/// 记录最近一次成功调用。只更新已知 principal，未知名字静默忽略。
pub async fn touch(pool: &PgPool, principal: &str) -> AppResult<()> {
    sqlx::query("UPDATE capability_signers SET last_used_at = NOW() WHERE principal = $1")
        .bind(principal)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn create(pool: &PgPool, req: CreateRequest, ctx: &AuditContext) -> AppResult<Signer> {
    validate(&req.principal, &req.public_key)?;
    let active: Option<(bool, String)> =
        sqlx::query_as("SELECT is_active, role FROM users WHERE id = $1")
            .bind(req.user_id)
            .fetch_optional(pool)
            .await?;
    match active {
        Some((true, role)) if matches!(role.as_str(), "admin" | "super_admin") => {}
        Some((true, _)) => {
            return Err(AppError::BadRequest(
                "签名者只能绑定管理员账号，否则无法执行写操作".into(),
            ))
        }
        Some((false, _)) => return Err(AppError::BadRequest("该用户已被禁用".into())),
        None => return Err(AppError::BadRequest("用户不存在".into())),
    }
    let signer: Signer = sqlx::query_as(&format!(
        "INSERT INTO capability_signers (principal, public_key, user_id, expires_at)
         VALUES ($1, $2, $3, $4) RETURNING {FIELDS}"
    ))
    .bind(&req.principal)
    .bind(&req.public_key)
    .bind(req.user_id)
    .bind(req.expires_at)
    .fetch_one(pool)
    .await
    .map_err(unique)?;
    audit::log(
        pool,
        "capability_signer.create",
        "capability_signer",
        &signer.principal,
        None,
        Some(json!({
            "principal": signer.principal,
            "user_id": signer.user_id,
            "enabled": signer.enabled,
            "expires_at": signer.expires_at,
        })),
        ctx.operator.clone(),
        ctx.ip_address.clone(),
        true,
        None,
    )
    .await?;
    Ok(signer)
}

pub async fn update(
    pool: &PgPool,
    id: i32,
    req: UpdateRequest,
    ctx: &AuditContext,
) -> AppResult<Signer> {
    let before = find(pool, id).await?;
    let enabled = req.enabled.unwrap_or(before.enabled);
    let expires_at: Option<DateTime<Utc>> = if req.clear_expires {
        None
    } else {
        req.expires_at.or(before.expires_at)
    };
    let signer: Signer = sqlx::query_as(&format!(
        "UPDATE capability_signers
         SET enabled = $2, expires_at = $3, updated_at = NOW()
         WHERE id = $1 RETURNING {FIELDS}"
    ))
    .bind(id)
    .bind(enabled)
    .bind(expires_at)
    .fetch_one(pool)
    .await?;
    audit::log(
        pool,
        "capability_signer.update",
        "capability_signer",
        &signer.principal,
        Some(json!({"enabled": before.enabled, "expires_at": before.expires_at})),
        Some(json!({"enabled": signer.enabled, "expires_at": signer.expires_at})),
        ctx.operator.clone(),
        ctx.ip_address.clone(),
        true,
        None,
    )
    .await?;
    Ok(signer)
}

pub async fn delete(pool: &PgPool, id: i32, ctx: &AuditContext) -> AppResult<()> {
    let signer = find(pool, id).await?;
    sqlx::query("DELETE FROM capability_signers WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    audit::log(
        pool,
        "capability_signer.delete",
        "capability_signer",
        &signer.principal,
        Some(json!({
            "principal": signer.principal,
            "public_key": signer.public_key,
            "user_id": signer.user_id,
        })),
        None,
        ctx.operator.clone(),
        ctx.ip_address.clone(),
        true,
        None,
    )
    .await?;
    Ok(())
}

async fn find(pool: &PgPool, id: i32) -> AppResult<Signer> {
    sqlx::query_as(&format!(
        "SELECT {FIELDS} FROM capability_signers WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("签名者不存在".into()))
}

fn validate(principal: &str, public_key: &str) -> AppResult<()> {
    if !valid_principal(principal) {
        return Err(AppError::BadRequest(
            "principal 只能包含小写字母、数字、连字符和下划线，长度 1-64".into(),
        ));
    }
    if !valid_public_key(public_key) {
        return Err(AppError::BadRequest(
            "公钥需为 ssh-ed25519 格式的单行内容".into(),
        ));
    }
    Ok(())
}

fn valid_principal(value: &str) -> bool {
    let mut bytes = value.bytes();
    let Some(first) = bytes.next() else {
        return false;
    };
    value.len() <= 64
        && (first.is_ascii_lowercase() || first.is_ascii_digit())
        && bytes.all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-' || byte == b'_'
        })
}

/// 只接受单行 Ed25519 公钥，避免换行注入 allowed_signers 文件。
fn valid_public_key(value: &str) -> bool {
    if value.contains('\n') || value.contains('\r') {
        return false;
    }
    let mut parts = value.split_whitespace();
    let kind = parts.next().unwrap_or_default();
    let body = parts.next().unwrap_or_default();
    kind == "ssh-ed25519"
        && !body.is_empty()
        && body.len() <= 200
        && body.bytes().all(|byte| {
            byte.is_ascii_alphanumeric() || byte == b'+' || byte == b'/' || byte == b'='
        })
}

fn unique(error: sqlx::Error) -> AppError {
    if let sqlx::Error::Database(ref database) = error {
        if database.constraint() == Some("uq_capability_signers_principal") {
            return AppError::Conflict("该 principal 已存在".into());
        }
    }
    AppError::Database(error)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_narrow_principals_and_ed25519_keys() {
        assert!(valid_principal("ranxin"));
        assert!(valid_principal("laptop-01"));
        assert!(!valid_principal("Ranxin"));
        assert!(!valid_principal("with space"));
        assert!(!valid_principal(""));
        assert!(valid_public_key(
            "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIabc+/=="
        ));
        assert!(valid_public_key("ssh-ed25519 AAAAC3Nza ranxin-api"));
        assert!(!valid_public_key("ssh-rsa AAAAB3Nza"));
        assert!(!valid_public_key("ssh-ed25519 AAA\nAC3"));
        assert!(!valid_public_key("ssh-ed25519"));
    }
}
