use super::{model::*, service};
use crate::{
    error::AppError,
    modules::auth::{model::AuthUser, service as auth},
    state::AppState,
};
use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Redirect, Response},
    Form, Json,
};
use serde_json::{json, Value};
use subtle::ConstantTimeEq;
use tower_cookies::Cookies;
use uuid::Uuid;

pub struct OAuthError(AppError);
impl From<AppError> for OAuthError {
    fn from(e: AppError) -> Self {
        Self(e)
    }
}
impl From<sqlx::Error> for OAuthError {
    fn from(e: sqlx::Error) -> Self {
        Self(AppError::Database(e))
    }
}
impl From<serde_json::Error> for OAuthError {
    fn from(e: serde_json::Error) -> Self {
        Self(AppError::Json(e))
    }
}
impl IntoResponse for OAuthError {
    fn into_response(self) -> Response {
        let (status, code) = match self.0 {
            AppError::Unauthorized(_) => (StatusCode::BAD_REQUEST, "invalid_grant"),
            AppError::Forbidden(_) => (StatusCode::BAD_REQUEST, "invalid_scope"),
            AppError::TooManyRequests(_) => {
                (StatusCode::TOO_MANY_REQUESTS, "temporarily_unavailable")
            }
            AppError::BadRequest(_) => (StatusCode::BAD_REQUEST, "invalid_request"),
            _ => (StatusCode::INTERNAL_SERVER_ERROR, "server_error"),
        };
        (
            status,
            [(header::CACHE_CONTROL, "no-store")],
            Json(json!({"error":code})),
        )
            .into_response()
    }
}

fn no_store(value: Value) -> Response {
    (
        [
            (header::CACHE_CONTROL, "no-store"),
            (header::PRAGMA, "no-cache"),
            (header::REFERRER_POLICY, "no-referrer"),
        ],
        Json(value),
    )
        .into_response()
}

async fn user(state: &AppState, cookies: &Cookies) -> Result<AuthUser, AppError> {
    let claims = auth::verify_token(
        &state.config,
        cookies.get("auth_token").map(|c| c.value().to_string()),
    )?;
    if auth::is_blacklisted(&state.pool, &claims.jti).await? {
        return Err(AppError::Unauthorized("登录已失效".into()));
    }
    let current: Option<(String, String)> =
        sqlx::query_as("SELECT username,role FROM users WHERE id=$1 AND is_active=true")
            .bind(claims.user_id)
            .fetch_optional(&state.pool)
            .await?;
    let (username, role) = current.ok_or_else(|| AppError::Unauthorized("账号已停用".into()))?;
    Ok(AuthUser {
        user_id: claims.user_id,
        username,
        role,
    })
}

pub async fn metadata(State(state): State<AppState>) -> Json<Value> {
    let issuer = &state.config.oauth_issuer;
    let scopes: Vec<&str> = state
        .config
        .oauth_resources
        .iter()
        .flat_map(|r| r.scopes.iter().map(String::as_str))
        .collect();
    Json(
        json!({"issuer":issuer,"authorization_endpoint":format!("{issuer}/oauth/authorize"),
        "token_endpoint":format!("{issuer}/oauth/token"),"registration_endpoint":format!("{issuer}/oauth/register"),
        "revocation_endpoint":format!("{issuer}/oauth/revoke"),"response_types_supported":["code"],
        "grant_types_supported":["authorization_code","refresh_token"],"token_endpoint_auth_methods_supported":["none"],
        "code_challenge_methods_supported":["S256"],"scopes_supported":scopes,
        "authorization_response_iss_parameter_supported":true}),
    )
}

pub async fn register(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<RegisterRequest>,
) -> Result<Response, OAuthError> {
    let ip = headers
        .get("x-real-ip")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("unknown")
        .to_string();
    let key = ("oauth-register".to_string(), ip);
    if state.rate_limiter.is_locked(&key).await {
        return Err(AppError::TooManyRequests("稍后再试".into()).into());
    }
    state.rate_limiter.record_failure(&key).await;
    if req.redirect_uris.is_empty()
        || req.redirect_uris.len() > 8
        || req
            .redirect_uris
            .iter()
            .any(|u| u.len() > 2048 || !service::valid_redirect(u))
        || req.client_name.len() > 120
        || req
            .token_endpoint_auth_method
            .as_deref()
            .is_some_and(|s| s != "none")
        || req.grant_types.as_ref().is_some_and(|g| {
            g.iter()
                .any(|s| s != "authorization_code" && s != "refresh_token")
        })
        || req
            .response_types
            .as_ref()
            .is_some_and(|g| g.iter().any(|s| s != "code"))
    {
        return Err(AppError::BadRequest("不支持的客户端元数据".into()).into());
    }
    let id = Uuid::new_v4().to_string();
    let name = if req.client_name.trim().is_empty() {
        "MCP 客户端"
    } else {
        req.client_name.trim()
    };
    sqlx::query("INSERT INTO oauth_clients(client_id,client_name,redirect_uris) VALUES($1,$2,$3)")
        .bind(&id)
        .bind(name)
        .bind(json!(req.redirect_uris))
        .execute(&state.pool)
        .await?;
    crate::modules::audit::service::log(
        &state.pool,
        "oauth.client.register",
        "oauth_client",
        &id,
        None,
        Some(json!({"redirect_uris":req.redirect_uris})),
        None,
        None,
        true,
        None,
    )
    .await?;
    let mut response = no_store(
        json!({"client_id":id,"client_name":name,"redirect_uris":req.redirect_uris,
        "token_endpoint_auth_method":"none","grant_types":["authorization_code","refresh_token"],"response_types":["code"]}),
    );
    *response.status_mut() = StatusCode::CREATED;
    Ok(response)
}

pub async fn authorize(
    State(state): State<AppState>,
    cookies: Cookies,
    Query(mut req): Query<AuthorizeRequest>,
) -> Result<Response, AppError> {
    service::validate_request(&state, &req).await?;
    let current = match user(&state, &cookies).await {
        Ok(u) => u,
        Err(AppError::Unauthorized(_)) => {
            let query = url::form_urlencoded::Serializer::new(String::new())
                .extend_pairs([
                    ("client_id", req.client_id.as_str()),
                    ("redirect_uri", &req.redirect_uri),
                    ("response_type", &req.response_type),
                    ("resource", &req.resource),
                    ("scope", &req.scope),
                    ("code_challenge", &req.code_challenge),
                    ("code_challenge_method", &req.code_challenge_method),
                    ("state", &req.state),
                ])
                .finish();
            let next = format!("/oauth/authorize?{query}");
            let query = url::form_urlencoded::Serializer::new(String::new())
                .append_pair("next", &next)
                .append_pair("reauth", "1")
                .finish();
            return Ok(Redirect::to(&format!("/login?{query}")).into_response());
        }
        Err(e) => return Err(e),
    };
    if req.scope.trim().is_empty() {
        req.scope = service::resolve_resource(&state, &req.resource)
            .await?
            .scopes
            .iter()
            .filter(|s| s.ends_with(":read"))
            .cloned()
            .collect::<Vec<_>>()
            .join(" ");
    }
    service::validate_scopes(
        &service::resolve_resource(&state, &req.resource).await?,
        &req.scope,
        &current.role,
    )?;
    let id = Uuid::new_v4();
    let csrf = service::secret();
    // The browser receives the CSRF secret only through the same-origin consent API.
    sqlx::query("INSERT INTO oauth_requests(id,user_id,request,csrf_hash) VALUES($1,$2,$3,$4)")
        .bind(id)
        .bind(current.user_id)
        .bind(json!(req))
        .bind(service::hash(&csrf))
        .execute(&state.pool)
        .await?;
    Ok(Redirect::to(&format!("/oauth/approve?request_id={id}")).into_response())
}

#[derive(serde::Deserialize)]
pub struct ConsentQuery {
    request_id: Uuid,
}

pub async fn consent(
    State(state): State<AppState>,
    cookies: Cookies,
    Query(q): Query<ConsentQuery>,
) -> Result<Response, AppError> {
    let current = user(&state, &cookies).await?;
    let csrf = service::secret();
    let row: Option<(Value,)> = sqlx::query_as("UPDATE oauth_requests SET csrf_hash=$3 WHERE id=$1 AND user_id=$2 AND expires_at>NOW() RETURNING request")
        .bind(q.request_id).bind(current.user_id).bind(service::hash(&csrf)).fetch_optional(&state.pool).await?;
    let (value,) =
        row.ok_or_else(|| AppError::BadRequest("授权请求已过期，请从客户端重新连接".into()))?;
    let req: AuthorizeRequest = serde_json::from_value(value)?;
    let client = service::validate_request(&state, &req).await?;
    Ok(no_store(
        json!({"client_name":client.client_name,"client_id":client.client_id,"resource":req.resource,
        "resource_name":service::resolve_resource(&state,&req.resource).await?.name,"scope":req.scope,
        "redirect_uri":req.redirect_uri,"csrf_token":csrf,"username":current.username}),
    ))
}

pub async fn decide(
    State(state): State<AppState>,
    cookies: Cookies,
    Json(decision): Json<Decision>,
) -> Result<Response, AppError> {
    let current = user(&state, &cookies).await?;
    let id = Uuid::parse_str(&decision.request_id)
        .map_err(|_| AppError::BadRequest("请求编号无效".into()))?;
    let mut tx = state.pool.begin().await?;
    let pending=sqlx::query_as::<_,PendingRequest>("SELECT user_id,request,csrf_hash FROM oauth_requests WHERE id=$1 AND expires_at>NOW() FOR UPDATE")
        .bind(id).fetch_optional(&mut *tx).await?.ok_or_else(||AppError::BadRequest("授权请求已过期或已处理".into()))?;
    if pending.user_id != current.user_id
        || !bool::from(
            service::hash(&decision.csrf_token)
                .as_bytes()
                .ct_eq(pending.csrf_hash.as_bytes()),
        )
    {
        return Err(AppError::Forbidden("授权请求校验失败".into()));
    }
    let req: AuthorizeRequest = serde_json::from_value(pending.request)?;
    service::validate_request(&state, &req).await?;
    service::validate_scopes(
        &service::resolve_resource(&state, &req.resource).await?,
        &req.scope,
        &current.role,
    )?;
    sqlx::query("DELETE FROM oauth_requests WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    let destination = if decision.approve {
        let code = service::secret();
        sqlx::query("INSERT INTO oauth_codes(code_hash,user_id,client_id,redirect_uri,resource,scope,code_challenge) VALUES($1,$2,$3,$4,$5,$6,$7)")
            .bind(service::hash(&code)).bind(current.user_id).bind(&req.client_id).bind(&req.redirect_uri).bind(&req.resource).bind(&req.scope).bind(&req.code_challenge).execute(&mut *tx).await?;
        service::callback(&req, &state.config.oauth_issuer, ("code", &code))?
    } else {
        service::callback(&req, &state.config.oauth_issuer, ("error", "access_denied"))?
    };
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,success) VALUES($1,'oauth_client',$2,$3,true)")
        .bind(if decision.approve {"oauth.consent.approve"} else {"oauth.consent.deny"})
        .bind(&req.client_id).bind(&current.username).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(no_store(json!({"redirect_url":destination})))
}

pub async fn token(
    State(state): State<AppState>,
    Form(req): Form<TokenRequest>,
) -> Result<Response, OAuthError> {
    Ok(no_store(service::exchange(&state, &req).await?))
}

pub async fn introspect(
    State(state): State<AppState>,
    headers: HeaderMap,
    Form(req): Form<InspectRequest>,
) -> Result<Response, AppError> {
    let key = headers
        .get("x-api-key")
        .and_then(|v| v.to_str().ok())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| AppError::Unauthorized("需要服务凭证".into()))?;
    let valid = crate::modules::api_key::service::verify_api_key(
        &state.pool,
        key,
        None,
        state.config.aes_key.as_ref(),
    )
    .await?;
    if !valid.valid {
        return Err(AppError::Unauthorized("服务凭证无效".into()));
    }
    let token: Option<(String,String,String,i32,i64)> = sqlx::query_as("SELECT t.scope,g.client_id,u.role,u.id,EXTRACT(EPOCH FROM t.expires_at)::BIGINT FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id JOIN users u ON u.id=g.user_id WHERE t.token_hash=$1 AND g.resource=$2 AND t.expires_at>NOW() AND g.expires_at>NOW() AND NOT g.revoked AND u.is_active")
        .bind(service::hash(&req.token)).bind(&req.resource).fetch_optional(&state.pool).await?;
    match token {
        Some((scope, client, role, uid, exp))
            if service::validate_scopes(
                &service::resolve_resource(&state, &req.resource).await?,
                &scope,
                &role,
            )
            .is_ok() =>
        {
            if !req.tool.is_empty() {
                if req.tool.len() > 120 {
                    return Err(AppError::BadRequest("工具名过长".into()));
                }
                let allowed = scope.split_whitespace().any(|s| s == req.required_scope);
                crate::modules::audit::service::log(&state.pool,"oauth.mcp.request","mcp_tool",&req.tool,None,
                    Some(json!({"client_id":client,"resource":req.resource,"required_scope":req.required_scope})),
                    Some(uid.to_string()),None,allowed,None).await?;
            }
            Ok(no_store(
                json!({"active":true,"scope":scope,"client_id":client,"sub":uid.to_string(),"aud":req.resource,"iss":state.config.oauth_issuer,"exp":exp}),
            ))
        }
        _ => Ok(no_store(json!({"active":false}))),
    }
}

pub async fn revoke_token(
    State(state): State<AppState>,
    Form(req): Form<RevokeRequest>,
) -> Result<Response, OAuthError> {
    let mut tx = state.pool.begin().await?;
    let ids:Vec<(Uuid,)> = sqlx::query_as("UPDATE oauth_grants SET revoked=true WHERE client_id=$1 AND id IN (SELECT grant_id FROM oauth_tokens WHERE token_hash=$2 OR refresh_hash=$2) RETURNING id")
        .bind(&req.client_id).bind(service::hash(&req.token)).fetch_all(&mut *tx).await?;
    for (id,) in ids {
        sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,success) VALUES('oauth.token.revoke','oauth_grant',$1,$2,true)")
            .bind(id.to_string()).bind(&req.client_id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(no_store(json!({})))
}

pub async fn grants(
    State(state): State<AppState>,
    cookies: Cookies,
) -> Result<Json<Value>, AppError> {
    let current = user(&state, &cookies).await?;
    let grants=sqlx::query_as::<_,Grant>("SELECT g.id,c.client_name,g.resource,g.scope,g.created_at,g.expires_at,g.revoked FROM oauth_grants g JOIN oauth_clients c USING(client_id) WHERE g.user_id=$1 ORDER BY g.created_at DESC LIMIT 200")
        .bind(current.user_id).fetch_all(&state.pool).await?;
    Ok(Json(json!({"success":true,"data":grants})))
}

pub async fn resources(State(state): State<AppState>) -> Result<Json<Value>, AppError> {
    Ok(Json(
        json!({"success":true,"data":crate::modules::mcp::governance::resources(&state).await?}),
    ))
}

pub async fn revoke_grant(
    State(state): State<AppState>,
    cookies: Cookies,
    Path(id): Path<Uuid>,
) -> Result<Json<Value>, AppError> {
    let current = user(&state, &cookies).await?;
    let mut tx = state.pool.begin().await?;
    let result = sqlx::query("UPDATE oauth_grants SET revoked=true WHERE id=$1 AND user_id=$2")
        .bind(id)
        .bind(current.user_id)
        .execute(&mut *tx)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("授权不存在".into()));
    }
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,success) VALUES('oauth.grant.revoke','oauth_grant',$1,$2,true)")
        .bind(id.to_string()).bind(&current.username).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"success":true})))
}
