use super::model::*;
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use chrono::Utc;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use uuid::Uuid;

pub fn secret() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

pub fn hash(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

pub fn valid_redirect(value: &str) -> bool {
    let Ok(url) = url::Url::parse(value) else {
        return false;
    };
    url.username().is_empty()
        && url.password().is_none()
        && url.fragment().is_none()
        && (url.scheme() == "https"
            || (url.scheme() == "http"
                && matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))))
}

pub fn pkce(verifier: &str, challenge: &str) -> bool {
    (43..=128).contains(&verifier.len())
        && verifier
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._~".contains(&b))
        && bool::from(
            URL_SAFE_NO_PAD
                .encode(Sha256::digest(verifier.as_bytes()))
                .as_bytes()
                .ct_eq(challenge.as_bytes()),
        )
}

pub fn validate_scopes(resource: &Resource, scope: &str, role: &str) -> AppResult<String> {
    let requested: Vec<&str> = scope.split_whitespace().collect();
    if requested.is_empty()
        || requested.len() > 16
        || requested.iter().any(|s| {
            !resource.scopes.iter().any(|known| known == s)
                || (role == "viewer" && !s.ends_with(":read"))
        })
    {
        return Err(AppError::Forbidden(
            "请求的权限不受支持或超出账号权限".into(),
        ));
    }
    Ok(requested.join(" "))
}

pub async fn resolve_resource(state: &AppState, uri: &str) -> AppResult<Resource> {
    crate::modules::mcp::governance::resources(state)
        .await?
        .into_iter()
        .find(|r| r.resource == uri)
        .ok_or_else(|| AppError::BadRequest("未知的 MCP resource".into()))
}

pub async fn validate_request(state: &AppState, request: &AuthorizeRequest) -> AppResult<Client> {
    resolve_resource(state, &request.resource).await?;
    if request.response_type != "code"
        || request.code_challenge_method != "S256"
        || request.code_challenge.len() != 43
        || !request
            .code_challenge
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
        || request.state.len() > 2048
    {
        return Err(AppError::BadRequest("需要授权码流程和 S256 PKCE".into()));
    }
    let client = sqlx::query_as::<_, Client>(
        "SELECT client_id, client_name, redirect_uris FROM oauth_clients WHERE client_id=$1",
    )
    .bind(&request.client_id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(|| AppError::BadRequest("未知的 OAuth 客户端，请先注册".into()))?;
    let redirects: Vec<String> = serde_json::from_value(client.redirect_uris.clone())?;
    if !valid_redirect(&request.redirect_uri) || !redirects.contains(&request.redirect_uri) {
        return Err(AppError::BadRequest("回调地址未登记".into()));
    }
    Ok(client)
}

pub fn callback(
    request: &AuthorizeRequest,
    issuer: &str,
    value: (&str, &str),
) -> AppResult<String> {
    let mut url = url::Url::parse(&request.redirect_uri)
        .map_err(|_| AppError::BadRequest("回调地址无效".into()))?;
    url.query_pairs_mut()
        .append_pair(value.0, value.1)
        .append_pair("state", &request.state)
        .append_pair("iss", issuer);
    Ok(url.into())
}

pub async fn exchange(state: &AppState, request: &TokenRequest) -> AppResult<serde_json::Value> {
    resolve_resource(state, &request.resource).await?;
    let mut tx = state.pool.begin().await?;
    let (grant_id, scope) = match request.grant_type.as_str() {
        "authorization_code" => {
            let code = sqlx::query_as::<_, Code>("SELECT user_id, client_id, redirect_uri, resource, scope, code_challenge FROM oauth_codes WHERE code_hash=$1 AND expires_at>NOW() FOR UPDATE")
                .bind(hash(&request.code)).fetch_optional(&mut *tx).await?
                .ok_or_else(|| AppError::Unauthorized("授权码无效或已使用".into()))?;
            if code.client_id != request.client_id
                || code.redirect_uri != request.redirect_uri
                || code.resource != request.resource
                || !pkce(&request.code_verifier, &code.code_challenge)
            {
                return Err(AppError::Unauthorized("授权码绑定或 PKCE 校验失败".into()));
            }
            let role: Option<(String,)> =
                sqlx::query_as("SELECT role FROM users WHERE id=$1 AND is_active=true")
                    .bind(code.user_id)
                    .fetch_optional(&mut *tx)
                    .await?;
            let role = role.ok_or_else(|| AppError::Unauthorized("账号已停用".into()))?;
            validate_scopes(
                &resolve_resource(state, &code.resource).await?,
                &code.scope,
                &role.0,
            )?;
            sqlx::query("DELETE FROM oauth_codes WHERE code_hash=$1")
                .bind(hash(&request.code))
                .execute(&mut *tx)
                .await?;
            let id = Uuid::new_v4();
            sqlx::query("INSERT INTO oauth_grants(id,user_id,client_id,resource,scope) VALUES($1,$2,$3,$4,$5)")
                .bind(id).bind(code.user_id).bind(&code.client_id).bind(&code.resource).bind(&code.scope).execute(&mut *tx).await?;
            (id, code.scope)
        }
        "refresh_token" => {
            let token = sqlx::query_as::<_, Refresh>("SELECT g.id AS grant_id, g.user_id, g.client_id, g.resource, t.scope, t.used, g.revoked, g.expires_at FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id WHERE t.refresh_hash=$1 FOR UPDATE OF t,g")
                .bind(hash(&request.refresh_token)).fetch_optional(&mut *tx).await?
                .ok_or_else(|| AppError::Unauthorized("刷新令牌无效".into()))?;
            if token.client_id != request.client_id || token.resource != request.resource {
                return Err(AppError::Unauthorized("刷新令牌目标不匹配".into()));
            }
            if token.used {
                sqlx::query("UPDATE oauth_grants SET revoked=true WHERE id=$1")
                    .bind(token.grant_id)
                    .execute(&mut *tx)
                    .await?;
                sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,success) VALUES('oauth.refresh.reuse','oauth_grant',$1,$2,false)")
                    .bind(token.grant_id.to_string()).bind(&request.client_id).execute(&mut *tx).await?;
                tx.commit().await?;
                return Err(AppError::Unauthorized(
                    "刷新令牌重复使用，授权已撤销".into(),
                ));
            }
            if token.revoked || token.expires_at <= Utc::now() {
                return Err(AppError::Unauthorized("授权已失效".into()));
            }
            let role: Option<(String,)> =
                sqlx::query_as("SELECT role FROM users WHERE id=$1 AND is_active=true")
                    .bind(token.user_id)
                    .fetch_optional(&mut *tx)
                    .await?;
            let role = role.ok_or_else(|| AppError::Unauthorized("账号已停用".into()))?;
            let scope = request.scope.clone().unwrap_or(token.scope.clone());
            if scope
                .split_whitespace()
                .any(|s| !token.scope.split_whitespace().any(|old| old == s))
            {
                return Err(AppError::Forbidden("刷新时不能扩大权限".into()));
            }
            validate_scopes(
                &resolve_resource(state, &token.resource).await?,
                &scope,
                &role.0,
            )?;
            sqlx::query("UPDATE oauth_tokens SET used=true WHERE refresh_hash=$1")
                .bind(hash(&request.refresh_token))
                .execute(&mut *tx)
                .await?;
            (token.grant_id, scope)
        }
        _ => return Err(AppError::BadRequest("不支持的 grant_type".into())),
    };
    let access = format!("rxo_{}", secret());
    let refresh = format!("rxr_{}", secret());
    // Scope belongs to each token as refresh can narrow it without changing earlier tokens.
    sqlx::query(
        "INSERT INTO oauth_tokens(token_hash,refresh_hash,grant_id,scope) VALUES($1,$2,$3,$4)",
    )
    .bind(hash(&access))
    .bind(hash(&refresh))
    .bind(grant_id)
    .bind(&scope)
    .execute(&mut *tx)
    .await?;
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,success) VALUES('oauth.token.issue','oauth_grant',$1,$2,true)")
        .bind(grant_id.to_string()).bind(&request.client_id).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(
        serde_json::json!({"access_token":access,"token_type":"Bearer","expires_in":3600,"refresh_token":refresh,"scope":scope}),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn pkce_rfc7636_vector_and_rejections() {
        assert!(pkce(
            "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        ));
        assert!(!pkce(
            "short",
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        ));
        assert!(!pkce(
            &"x".repeat(43),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        ));
    }
    #[test]
    fn redirect_rejects_credentials_fragments_and_insecure_remote() {
        for uri in [
            "javascript:alert(1)",
            "https://user:pass@example.org/cb",
            "https://example.org/cb#token",
            "http://example.org/cb",
            "http://127.0.0.1.evil.org/cb",
        ] {
            assert!(!valid_redirect(uri), "{uri}");
        }
        for uri in [
            "https://chatgpt.com/connector_platform_oauth_redirect",
            "http://127.0.0.1:1234/callback",
        ] {
            assert!(valid_redirect(uri));
        }
    }
    #[test]
    fn scope_cannot_cross_resource_or_exceed_viewer() {
        let r = Resource {
            name: "Blog".into(),
            resource: "https://example.org/mcp/".into(),
            scopes: vec!["blog:read".into(), "blog:write".into()],
        };
        assert!(validate_scopes(&r, "blog:read", "viewer").is_ok());
        for scope in ["blog:write", "memory:read", "", "blog:read blog:write"] {
            assert!(validate_scopes(&r, scope, "viewer").is_err());
        }
        assert!(validate_scopes(&r, "blog:read blog:write", "admin").is_ok());
    }
}
