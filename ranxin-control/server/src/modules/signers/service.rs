use chrono::{DateTime, Duration, Utc};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    extractors::AuditContext,
    modules::audit::service as audit,
};

use super::model::{
    AllowedSigner, ClaimInfo, CreateRequest, RegisterRequest, RegisterResponse, Signer,
    SignerRequest, UpdateRequest,
};

const FIELDS: &str = "id, principal, display_name, public_key, user_id, enabled, \
     expires_at, last_used_at, created_at";

/// 临时登记的认领链接有效期。
const REQUEST_TTL_MINUTES: i64 = 5;
/// principal 的固定域名后缀，表示这是签名者身份而不是邮箱。
const PRINCIPAL_DOMAIN: &str = "signers.ranxin.cc";

const REQUEST_FIELDS: &str = "keyid, principal, public_key, ip_address, user_agent, device, \
     status, created_at, expires_at, claimed_at, claimed_by, signer_id";

pub async fn list(pool: &PgPool) -> AppResult<Vec<Signer>> {
    Ok(sqlx::query_as(&format!(
        "SELECT {FIELDS} FROM signers ORDER BY created_at DESC"
    ))
    .fetch_all(pool)
    .await?)
}

/// 公开给 ranxin-skill 的验签目录：只含启用且未过期的条目。
/// `can_write` 跟随用户当前角色，角色降级会在下一次刷新时生效。
pub async fn allowed(pool: &PgPool) -> AppResult<Vec<AllowedSigner>> {
    Ok(sqlx::query_as(
        "SELECT s.principal, s.public_key, s.user_id, s.expires_at,
                (u.role IN ('admin', 'super_admin')) AS can_write
         FROM signers s JOIN users u ON u.id = s.user_id
         WHERE s.enabled AND u.is_active AND (s.expires_at IS NULL OR s.expires_at > NOW())
         ORDER BY s.principal",
    )
    .fetch_all(pool)
    .await?)
}

/// 记录最近一次成功调用。只更新已知 principal，未知名字静默忽略。
pub async fn touch(pool: &PgPool, principal: &str) -> AppResult<()> {
    sqlx::query("UPDATE signers SET last_used_at = NOW() WHERE principal = $1")
        .bind(principal)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn create(pool: &PgPool, req: CreateRequest, ctx: &AuditContext) -> AppResult<Signer> {
    validate(&req.principal, &req.public_key)?;
    ensure_writable_user(pool, req.user_id).await?;
    let signer = insert(
        pool,
        &req.principal,
        req.display_name.as_deref(),
        &req.public_key,
        req.user_id,
        req.expires_at,
    )
    .await?;
    audit::log(
        pool,
        "signer.create",
        "signer",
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

async fn ensure_writable_user(pool: &PgPool, user_id: i32) -> AppResult<()> {
    let active: Option<(bool, String)> =
        sqlx::query_as("SELECT is_active, role FROM users WHERE id = $1")
            .bind(user_id)
            .fetch_optional(pool)
            .await?;
    match active {
        Some((true, role)) if matches!(role.as_str(), "admin" | "super_admin") => Ok(()),
        Some((true, _)) => Err(AppError::BadRequest(
            "签名者只能绑定管理员账号，否则无法执行写操作".into(),
        )),
        Some((false, _)) => Err(AppError::BadRequest("该用户已被禁用".into())),
        None => Err(AppError::BadRequest("用户不存在".into())),
    }
}

async fn insert(
    pool: &PgPool,
    principal: &str,
    display_name: Option<&str>,
    public_key: &str,
    user_id: i32,
    expires_at: Option<DateTime<Utc>>,
) -> AppResult<Signer> {
    let display_name = match display_name.map(str::trim) {
        None | Some("") => None,
        Some(value) if value.chars().count() > 128 => {
            return Err(AppError::BadRequest("设备名称最多 128 个字符".into()));
        }
        Some(value) => Some(value.to_string()),
    };
    sqlx::query_as(&format!(
        "INSERT INTO signers (principal, display_name, public_key, user_id, expires_at)
         VALUES ($1, $2, $3, $4, $5) RETURNING {FIELDS}"
    ))
    .bind(principal)
    .bind(display_name)
    .bind(public_key)
    .bind(user_id)
    .bind(expires_at)
    .fetch_one(pool)
    .await
    .map_err(unique)
}

pub async fn update(
    pool: &PgPool,
    id: i32,
    req: UpdateRequest,
    ctx: &AuditContext,
) -> AppResult<Signer> {
    let before = find(pool, id).await?;
    let enabled = req.enabled.unwrap_or(before.enabled);
    let display_name = match req.display_name {
        Some(value) => {
            let value = value.trim();
            if value.chars().count() > 128 {
                return Err(AppError::BadRequest("设备名称最多 128 个字符".into()));
            }
            if value.is_empty() {
                None
            } else {
                Some(value.to_string())
            }
        }
        None => before.display_name.clone(),
    };
    let expires_at: Option<DateTime<Utc>> = if req.clear_expires {
        None
    } else {
        req.expires_at.or(before.expires_at)
    };
    let signer: Signer = sqlx::query_as(&format!(
        "UPDATE signers
         SET enabled = $2, expires_at = $3, display_name = $4, updated_at = NOW()
         WHERE id = $1 RETURNING {FIELDS}"
    ))
    .bind(id)
    .bind(enabled)
    .bind(expires_at)
    .bind(display_name)
    .fetch_one(pool)
    .await?;
    audit::log(
        pool,
        "signer.update",
        "signer",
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
    sqlx::query("DELETE FROM signers WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    audit::log(
        pool,
        "signer.delete",
        "signer",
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
    sqlx::query_as(&format!("SELECT {FIELDS} FROM signers WHERE id = $1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("签名者不存在".into()))
}

// ─── 客户端自注册与认领 ──────────────────────────────────────────────────

/// 生成 principal：signer-<uuid>@signers.ranxin.cc，一经生成不再修改。
pub fn new_principal() -> String {
    format!("signer-{}@{}", Uuid::new_v4(), PRINCIPAL_DOMAIN)
}

pub async fn register(
    pool: &PgPool,
    req: RegisterRequest,
    public_url: &str,
    ip_address: Option<String>,
    user_agent: Option<String>,
) -> AppResult<RegisterResponse> {
    if !valid_public_key(&req.public_key) {
        return Err(AppError::BadRequest(
            "公钥需为 ssh-ed25519 格式的单行内容".into(),
        ));
    }
    if req
        .device
        .as_ref()
        .is_some_and(|device| device.to_string().len() > 2048)
    {
        return Err(AppError::BadRequest("device 信息过大".into()));
    }
    let keyid = Uuid::new_v4();
    let principal = new_principal();
    let expires_at = Utc::now() + Duration::minutes(REQUEST_TTL_MINUTES);
    let (keyid, principal, expires_at): (Uuid, String, DateTime<Utc>) = sqlx::query_as(
        "INSERT INTO signer_requests
         (keyid, principal, public_key, ip_address, user_agent, device, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING keyid, principal, expires_at",
    )
    .bind(keyid)
    .bind(&principal)
    .bind(&req.public_key)
    .bind(&ip_address)
    .bind(&user_agent)
    .bind(&req.device)
    .bind(expires_at)
    .fetch_one(pool)
    .await?;
    Ok(RegisterResponse {
        keyid,
        principal,
        claim_url: format!("{public_url}/signers/claim?name={keyid}"),
        expires_at,
    })
}

pub async fn claim_info(pool: &PgPool, keyid: Uuid, user_id: i32) -> AppResult<ClaimInfo> {
    let mut request = find_request(pool, keyid).await?;
    if request.status == "pending" && request.expires_at <= Utc::now() {
        expire_request(pool, keyid).await?;
        request.status = "expired".into();
        request.public_key = None;
    }
    let signer_enabled = match request.signer_id {
        Some(id) => {
            sqlx::query_scalar::<_, bool>("SELECT enabled FROM signers WHERE id = $1")
                .bind(id)
                .fetch_optional(pool)
                .await?
        }
        None => None,
    };
    Ok(ClaimInfo {
        claimed_by_me: request.claimed_by == Some(user_id),
        request,
        signer_enabled,
    })
}

pub async fn claim(
    pool: &PgPool,
    keyid: Uuid,
    user_id: i32,
    ctx: &AuditContext,
) -> AppResult<Signer> {
    ensure_active_user(pool, user_id).await?;
    let mut tx = pool.begin().await?;
    let request: Option<SignerRequest> = sqlx::query_as(&format!(
        "SELECT {REQUEST_FIELDS} FROM signer_requests WHERE keyid = $1 FOR UPDATE"
    ))
    .bind(keyid)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(request) = request else {
        return Err(AppError::NotFound("认领链接不存在".into()));
    };
    if request.status == "claimed" {
        if request.claimed_by == Some(user_id) {
            if let Some(signer_id) = request.signer_id {
                let signer: Signer =
                    sqlx::query_as(&format!("SELECT {FIELDS} FROM signers WHERE id = $1"))
                        .bind(signer_id)
                        .fetch_one(&mut *tx)
                        .await?;
                tx.commit().await?;
                return Ok(signer);
            }
        }
        return Err(AppError::Conflict("该密钥已被其他用户认领".into()));
    }
    if request.status == "expired" || request.expires_at <= Utc::now() {
        sqlx::query(
            "UPDATE signer_requests
             SET status = 'expired', public_key = NULL
             WHERE keyid = $1",
        )
        .bind(keyid)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        return Err(AppError::Gone("认领链接已过期，请重新注册".into()));
    }
    let public_key = request
        .public_key
        .clone()
        .ok_or_else(|| AppError::Gone("认领链接已过期，请重新注册".into()))?;
    let display_name = request
        .device
        .as_ref()
        .and_then(|device| device.get("hostname"))
        .and_then(|value| value.as_str())
        .map(str::trim)
        .filter(|value| !value.is_empty() && value.chars().count() <= 128)
        .map(str::to_string);
    let signer: Signer = sqlx::query_as(&format!(
        "INSERT INTO signers (principal, display_name, public_key, user_id, expires_at, enabled)
         VALUES ($1, $2, $3, $4, NULL, FALSE) RETURNING {FIELDS}"
    ))
    .bind(&request.principal)
    .bind(display_name)
    .bind(&public_key)
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE signer_requests
         SET status = 'claimed', claimed_at = NOW(), claimed_by = $2,
             signer_id = $3
         WHERE keyid = $1",
    )
    .bind(keyid)
    .bind(user_id)
    .bind(signer.id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    audit::log(
        pool,
        "signer.claim",
        "signer",
        &signer.principal,
        None,
        Some(json!({
            "link_principal": request.principal,
            "requester_ip": request.ip_address,
            "user_agent": request.user_agent,
        })),
        ctx.operator.clone(),
        ctx.ip_address.clone(),
        true,
        None,
    )
    .await?;
    Ok(signer)
}

pub async fn activate(
    pool: &PgPool,
    id: i32,
    user_id: i32,
    is_super_admin: bool,
    ctx: &AuditContext,
) -> AppResult<Signer> {
    let before = find(pool, id).await?;
    if before.user_id != user_id && !is_super_admin {
        return Err(AppError::Forbidden("只能启用自己认领的签名者".into()));
    }
    let signer: Signer = sqlx::query_as(&format!(
        "UPDATE signers
         SET enabled = TRUE, activated_at = COALESCE(activated_at, NOW()), updated_at = NOW()
         WHERE id = $1 RETURNING {FIELDS}"
    ))
    .bind(id)
    .fetch_one(pool)
    .await?;
    audit::log(
        pool,
        "signer.activate",
        "signer",
        &signer.principal,
        Some(json!({ "enabled": before.enabled })),
        Some(json!({ "enabled": true })),
        ctx.operator.clone(),
        ctx.ip_address.clone(),
        true,
        None,
    )
    .await?;
    Ok(signer)
}

/// 清理过期的临时登记：清空公钥，保留 IP、UA、设备与时间用于留痕。
pub async fn cleanup_expired(pool: &PgPool) -> AppResult<u64> {
    let result = sqlx::query(
        "UPDATE signer_requests
         SET status = 'expired', public_key = NULL
         WHERE status = 'pending' AND expires_at <= NOW()",
    )
    .execute(pool)
    .await?;
    Ok(result.rows_affected())
}

async fn find_request(pool: &PgPool, keyid: Uuid) -> AppResult<SignerRequest> {
    sqlx::query_as(&format!(
        "SELECT {REQUEST_FIELDS} FROM signer_requests WHERE keyid = $1"
    ))
    .bind(keyid)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("认领链接不存在".into()))
}

async fn expire_request(pool: &PgPool, keyid: Uuid) -> AppResult<()> {
    sqlx::query(
        "UPDATE signer_requests
         SET status = 'expired', public_key = NULL
         WHERE keyid = $1 AND status = 'pending'",
    )
    .bind(keyid)
    .execute(pool)
    .await?;
    Ok(())
}

async fn ensure_active_user(pool: &PgPool, user_id: i32) -> AppResult<()> {
    let active: Option<bool> = sqlx::query_scalar("SELECT is_active FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_optional(pool)
        .await?;
    match active {
        Some(true) => Ok(()),
        Some(false) => Err(AppError::Forbidden("账号已被禁用".into())),
        None => Err(AppError::Unauthorized("用户不存在".into())),
    }
}

fn validate(principal: &str, public_key: &str) -> AppResult<()> {
    if !valid_principal(principal) {
        return Err(AppError::BadRequest(
            "principal 只能包含小写字母、数字、点、@、连字符和下划线，长度 1-128".into(),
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
    value.len() <= 128
        && (first.is_ascii_lowercase() || first.is_ascii_digit())
        && bytes.all(|byte| {
            byte.is_ascii_lowercase()
                || byte.is_ascii_digit()
                || matches!(byte, b'-' | b'_' | b'.' | b'@')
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
        if database.constraint() == Some("uq_signers_principal") {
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
        assert!(valid_principal(
            "signer-019ab123-4567-7890-abcd-ef0123456789@signers.ranxin.cc"
        ));
        assert_eq!(new_principal().split('@').nth(1), Some("signers.ranxin.cc"));
        assert!(valid_principal("a.b@c"));
        assert!(!valid_principal("Ranxin"));
        assert!(!valid_principal("with space"));
        assert!(!valid_principal("@start"));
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
