use axum::{
    body::Bytes,
    extract::DefaultBodyLimit,
    extract::{Path, State},
    http::HeaderMap,
    routing::post,
    Json, Router,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    process::Stdio,
    sync::{LazyLock, Mutex},
    time::{Duration, Instant},
};
use tokio::{io::AsyncWriteExt, process::Command, sync::Semaphore};
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    modules::mcp::security::{backend_path, BackendRequest},
    state::AppState,
};

const PREFIX: &str = "agent-memory.";
const NAMESPACE: &str = "ranxin-agent-memory";
const WINDOW: u64 = 60;
const NONCE_TTL: Duration = Duration::from_secs(180);
static VERIFY_SLOTS: Semaphore = Semaphore::const_new(8);
static NONCES: LazyLock<Mutex<HashMap<(i32, String), Instant>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

#[derive(sqlx::FromRow)]
struct Signer {
    id: i32,
    public_key: String,
    user_id: i32,
    username: String,
    role: String,
}

#[derive(Deserialize, Serialize)]
struct Delegation {
    signer_id: i32,
    principal: String,
    tool: String,
    aud: String,
    exp: i64,
}

pub(crate) fn routes() -> Router<AppState> {
    Router::new()
        .route("/internal/agent/memory/exchange/{tool}", post(exchange))
        .route("/internal/agent/memory/verify", post(verify))
        .layer(DefaultBodyLimit::max(8 * 1024 * 1024))
}

async fn verify(
    State(state): State<AppState>,
    Json(request): Json<BackendRequest>,
) -> AppResult<Json<Value>> {
    verify_backend(&state, request).await.map(Json)
}

fn unauthorized() -> AppError {
    AppError::Unauthorized("签名或委托无效".into())
}

fn unavailable() -> AppError {
    AppError::Internal("签名授权服务暂不可用".into())
}

fn writes(tool: &str) -> AppResult<bool> {
    match tool {
        "search_user_memory"
        | "search_project_knowledge"
        | "load_design_philosophy"
        | "search_architecture_decision"
        | "list_memories" => Ok(false),
        "remember_user_fact"
        | "store_project_knowledge"
        | "remember_design_philosophy"
        | "record_architecture_decision"
        | "remember_episodic"
        | "delete_memories"
        | "feedback_memory" => Ok(true),
        _ => Err(AppError::NotFound("未知记忆能力".into())),
    }
}

async fn signer(state: &AppState, principal: &str) -> AppResult<Signer> {
    sqlx::query_as(
        "SELECT s.id, s.public_key, u.id AS user_id, u.username, u.role
         FROM signers s JOIN users u ON u.id = s.user_id
         WHERE s.principal = $1 AND s.enabled AND u.is_active
           AND (s.expires_at IS NULL OR s.expires_at > NOW())",
    )
    .bind(principal)
    .fetch_optional(&state.pool)
    .await
    .map_err(|_| unavailable())?
    .ok_or_else(unauthorized)
}

fn require_tool_access(signer: &Signer, tool: &str) -> AppResult<()> {
    if writes(tool)? && !matches!(signer.role.as_str(), "admin" | "super_admin") {
        return Err(AppError::Forbidden("签名者没有写权限".into()));
    }
    Ok(())
}

fn header<'a>(headers: &'a HeaderMap, name: &str) -> AppResult<&'a str> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .ok_or_else(unauthorized)
}

fn canonical_nonce<'a>(canon: &'a str, tool: &str, body: &[u8], now: i64) -> AppResult<&'a str> {
    let fields: Vec<_> = canon.split('|').collect();
    let [version, method, path, digest, issued, nonce] = fields.as_slice() else {
        return Err(unauthorized());
    };
    let issued: i64 = issued.parse().map_err(|_| unauthorized())?;
    if *version != "v1"
        || *method != "POST"
        || *path != format!("/api/agent/{tool}")
        || *digest != format!("{:x}", Sha256::digest(body))
        || now.abs_diff(issued) > WINDOW
        || nonce.len() != 32
        || !nonce
            .bytes()
            .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
    {
        return Err(unauthorized());
    }
    Ok(nonce)
}

async fn verify_ssh(
    principal: &str,
    public_key: &str,
    canon: &[u8],
    signature: &[u8],
) -> AppResult<()> {
    let _permit = VERIFY_SLOTS.try_acquire().map_err(|_| unavailable())?;
    if principal.is_empty()
        || !principal
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_.@".contains(&b))
        || public_key.contains(['\r', '\n'])
    {
        return Err(unauthorized());
    }

    let directory =
        std::env::temp_dir().join(format!("ranxin-memory-signature-{}", Uuid::new_v4()));
    tokio::fs::create_dir(&directory)
        .await
        .map_err(|_| unavailable())?;
    let result = async {
        let allowed = directory.join("allowed");
        let sig = directory.join("signature");
        tokio::fs::write(&allowed, format!("{principal} {public_key}\n"))
            .await
            .map_err(|_| unavailable())?;
        tokio::fs::write(&sig, signature)
            .await
            .map_err(|_| unavailable())?;

        let mut child = Command::new("ssh-keygen")
            .args(["-Y", "verify", "-f"])
            .arg(allowed)
            .args(["-I", principal, "-n", NAMESPACE, "-s"])
            .arg(sig)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .kill_on_drop(true)
            .spawn()
            .map_err(|_| unavailable())?;
        tokio::time::timeout(Duration::from_secs(3), async {
            let mut input = child.stdin.take().ok_or_else(unavailable)?;
            input.write_all(canon).await.map_err(|_| unauthorized())?;
            drop(input);
            let status = child.wait().await.map_err(|_| unavailable())?;
            if !status.success() {
                return Err(unauthorized());
            }
            Ok(())
        })
        .await
        .map_err(|_| unavailable())?
    }
    .await;
    let _ = tokio::fs::remove_file(directory.join("signature")).await;
    let _ = tokio::fs::remove_file(directory.join("allowed")).await;
    let _ = tokio::fs::remove_dir(directory).await;
    result
}

fn consume_nonce(signer_id: i32, nonce: &str) -> AppResult<()> {
    let now = Instant::now();
    let mut seen = NONCES.lock().map_err(|_| unavailable())?;
    seen.retain(|_, expires| *expires > now);
    if seen.len() >= 16_384 {
        return Err(unavailable());
    }
    match seen.entry((signer_id, nonce.to_owned())) {
        std::collections::hash_map::Entry::Occupied(_) => Err(unauthorized()),
        std::collections::hash_map::Entry::Vacant(entry) => {
            entry.insert(now + NONCE_TTL);
            Ok(())
        }
    }
}

// Separate this token from login JWTs and from delegations for other backends.
fn signing_key(state: &AppState) -> [u8; 32] {
    let mut hash = Sha256::new();
    hash.update(b"ranxin:agent-memory:delegation:v1\0");
    hash.update(state.config.jwt_secret.as_bytes());
    hash.finalize().into()
}

async fn exchange(
    State(state): State<AppState>,
    Path(tool): Path<String>,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Json<Value>> {
    let principal = header(&headers, "x-rx-principal")?;
    let canon = STANDARD
        .decode(header(&headers, "x-rx-canon")?)
        .map_err(|_| unauthorized())?;
    let signature = STANDARD
        .decode(header(&headers, "x-rx-sig")?)
        .map_err(|_| unauthorized())?;
    let canon_text = std::str::from_utf8(&canon).map_err(|_| unauthorized())?;
    let nonce = canonical_nonce(canon_text, &tool, &body, chrono::Utc::now().timestamp())?;
    let signer = signer(&state, principal).await?;
    verify_ssh(principal, &signer.public_key, &canon, &signature).await?;
    consume_nonce(signer.id, nonce)?;
    require_tool_access(&signer, &tool)?;
    let claims = Delegation {
        signer_id: signer.id,
        principal: principal.to_owned(),
        tool,
        aud: NAMESPACE.into(),
        exp: chrono::Utc::now().timestamp() + 60,
    };
    let token = encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(&signing_key(&state)),
    )
    .map_err(|_| unavailable())?;
    if let Err(error) = super::service::touch(&state.pool, principal).await {
        tracing::warn!(%error, "unable to update memory signer last-used time");
    }
    Ok(Json(json!({"token": format!("{PREFIX}{token}")})))
}

async fn verify_backend(state: &AppState, request: BackendRequest) -> AppResult<Value> {
    let mut validation = Validation::new(Algorithm::HS256);
    validation.set_audience(&[NAMESPACE]);
    validation.leeway = 0;
    let token = request
        .token
        .strip_prefix(PREFIX)
        .ok_or_else(unauthorized)?;
    let claims = decode::<Delegation>(
        token,
        &DecodingKey::from_secret(&signing_key(state)),
        &validation,
    )
    .map_err(|_| unauthorized())?
    .claims;
    if request.backend != "memory"
        || !backend_path(
            &claims.tool,
            &request.backend,
            &request.method,
            &request.path,
        )
    {
        return Err(AppError::Forbidden("委托不允许访问该接口".into()));
    }
    let signer = signer(state, &claims.principal).await?;
    require_tool_access(&signer, &claims.tool)?;
    if signer.id != claims.signer_id {
        return Err(unauthorized());
    }
    Ok(json!({
        "active": true, "sub": signer.username, "user_id": signer.user_id,
        "client_id": claims.principal, "role": signer.role,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn binds_proof_to_tool_body_time_and_one_nonce() {
        let now = 1700000000;
        let body = b"{}";
        let nonce = "0123456789abcdef0123456789abcdef";
        let canon = format!(
            "v1|POST|/api/agent/list_memories|{:x}|{now}|{nonce}",
            Sha256::digest(body)
        );
        assert_eq!(
            canonical_nonce(&canon, "list_memories", body, now).unwrap(),
            nonce
        );
        assert!(canonical_nonce(&canon, "delete_memories", body, now).is_err());
        assert!(canonical_nonce(&canon, "list_memories", b"{ }", now).is_err());
        assert!(canonical_nonce(&canon, "list_memories", body, now + 61).is_err());
        assert!(consume_nonce(-1, nonce).is_ok());
        assert!(consume_nonce(-1, nonce).is_err());
        assert!(!writes("search_project_knowledge").unwrap());
        assert!(writes("feedback_memory").unwrap());
    }
}
