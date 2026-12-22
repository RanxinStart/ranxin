use axum::{
    extract::State,
    http::{header, StatusCode},
    response::IntoResponse,
    routing::post,
    Json, Router,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};
use serde_json::json;
use std::time::Duration;

use crate::AppState;

use super::model::{AuthClaims, ControlLoginResponse, LoginRequest, LoginResponse};

/// 鉴权模块路由
pub fn routes() -> Router<AppState> {
    Router::new().route("/login", post(login))
}

/// 登录 handler：代理调用 ranxin-control 统一鉴权中心
///
/// 将凭证转发给 control 的 /api/auth/login，从 Set-Cookie 提取 auth_token（JWT），
/// 用本地共享 JWT_SECRET 校验签名后返回给前端。
async fn login(
    State(state): State<AppState>,
    Json(req): Json<LoginRequest>,
) -> Result<impl IntoResponse, (StatusCode, Json<serde_json::Value>)> {
    if state.config.jwt_secret.is_empty() {
        return Err((
            StatusCode::SERVICE_UNAVAILABLE,
            Json(json!({ "error": "统一鉴权未就绪" })),
        ));
    }
    // 调用 control 统一鉴权登录 API
    let client = reqwest::Client::new();
    let control_login_url = format!(
        "{}/api/auth/login",
        state.config.control_url.trim_end_matches('/')
    );

    let resp = client
        .post(&control_login_url)
        .timeout(Duration::from_secs(12))
        .json(&json!({
            "username": req.username,
            "password": req.password,
        }))
        .send()
        .await
        .map_err(control_request_error)?;

    let status = resp.status();
    // 服务故障与无效凭据分开，避免提示用户反复尝试密码。
    if status.is_server_error() {
        tracing::warn!("Control login failed with status {}", status);
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": "统一鉴权服务暂不可用" })),
        ));
    }
    let resp_headers = resp.headers().clone();
    let body_text = resp.text().await.map_err(control_request_error)?;
    if !status.is_success() {
        let control_resp: ControlLoginResponse =
            serde_json::from_str(&body_text).unwrap_or_else(|_| ControlLoginResponse {
                success: false,
                data: None,
                error: Some("统一鉴权服务返回非 JSON 响应".to_string()),
            });
        let msg = control_resp.error.unwrap_or_else(|| "登录失败".to_string());
        let code = if status.as_u16() == 429 {
            StatusCode::TOO_MANY_REQUESTS
        } else {
            StatusCode::UNAUTHORIZED
        };
        return Err((code, Json(json!({ "error": msg }))));
    }

    // 解析 control 响应体
    let control_resp: ControlLoginResponse = serde_json::from_str(&body_text).map_err(|e| {
        tracing::error!(
            category = ?e.classify(),
            line = e.line(),
            column = e.column(),
            "Failed to parse control login response"
        );
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权服务响应解析失败" })),
        )
    })?;

    if !control_resp.success {
        return Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "登录失败" })),
        ));
    }

    // 从 Set-Cookie header 提取 auth_token（JWT）
    let token = extract_token_from_cookie(&resp_headers).ok_or_else(|| {
        tracing::error!("Control login success but no auth_token cookie found");
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权服务未返回 token" })),
        )
    })?;

    // 用本地共享 JWT_SECRET 校验 token 签名（确认 token 有效 + 提取 exp）
    let mut validation = Validation::new(Algorithm::HS256);
    validation.leeway = 0;
    validation.validate_exp = true;
    let token_data = decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &validation,
    )
    .map_err(|e| {
        tracing::error!(kind = ?e.kind(), "Token from control failed local validation");
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "统一鉴权 token 校验失败" })),
        )
    })?;

    tracing::info!(
        "User '{}' (id={}, role={}) logged in via control unified auth",
        token_data.claims.sub,
        token_data.claims.user_id,
        token_data.claims.role
    );

    Ok((
        [(header::CACHE_CONTROL, "no-store")],
        Json(LoginResponse {
            token,
            expires_at: token_data.claims.exp,
        }),
    ))
}

fn control_request_error(error: reqwest::Error) -> (StatusCode, Json<serde_json::Value>) {
    tracing::warn!(
        timeout = error.is_timeout(),
        connect = error.is_connect(),
        "Control login request failed"
    );
    if error.is_timeout() {
        (
            StatusCode::GATEWAY_TIMEOUT,
            Json(json!({ "error": "统一鉴权服务响应超时，请稍后重试" })),
        )
    } else {
        (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": "统一鉴权服务暂不可用" })),
        )
    }
}

/// 从响应头 Set-Cookie 中提取 auth_token 的值
fn extract_token_from_cookie(headers: &reqwest::header::HeaderMap) -> Option<String> {
    for value in headers.get_all(reqwest::header::SET_COOKIE) {
        if let Ok(s) = value.to_str() {
            for part in s.split(';') {
                let part = part.trim();
                if let Some(rest) = part.strip_prefix("auth_token=") {
                    return Some(rest.to_string());
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{config::Config, modules::upload::limiter::RateLimiter};
    use jsonwebtoken::{encode, EncodingKey, Header};
    use std::time::{SystemTime, UNIX_EPOCH};

    #[tokio::test]
    async fn control_session_response_uses_no_store_and_separates_service_errors() {
        let secret = uuid::Uuid::new_v4().to_string();
        let exp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as usize
            + 300;
        let expected = encode(
            &Header::default(),
            &AuthClaims {
                sub: "test".into(),
                user_id: 1,
                role: "user".into(),
                exp,
                iss: "test-control".into(),
                jti: "fixture".into(),
            },
            &EncodingKey::from_secret(secret.as_bytes()),
        )
        .unwrap();
        let fixture_token = expected.clone();
        let upstream = Router::new().route(
            "/api/auth/login",
            post(move |Json(input): Json<LoginRequest>| {
                let token = fixture_token.clone();
                async move {
                    if input.username == "unavailable" {
                        return (
                            StatusCode::SERVICE_UNAVAILABLE,
                            Json(json!({ "error": "upstream-private-placeholder" })),
                        )
                            .into_response();
                    }
                    if input.username == "denied" {
                        return (
                            StatusCode::UNAUTHORIZED,
                            Json(json!({ "error": "凭据不符" })),
                        )
                            .into_response();
                    }
                    (
                        [(
                            header::SET_COOKIE,
                            format!("auth_token={token}; HttpOnly; Path=/"),
                        )],
                        Json(json!({ "success": true })),
                    )
                        .into_response()
                }
            }),
        );
        let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let state = AppState {
            db_pool: sqlx::postgres::PgPoolOptions::new()
                .connect_lazy("postgres://localhost/test")
                .unwrap(),
            config: Config {
                database_url: String::new(),
                cos_secret_id: String::new(),
                cos_secret_key: String::new(),
                cos_bucket: String::new(),
                cos_region: String::new(),
                cos_custom_domain: None,
                app_name: "tools".into(),
                exempt_paths: vec![],
                public_apps: vec![],
                secured_paths: vec![],
                jwt_secret: secret,
                control_url: format!("http://{}", socket.local_addr().unwrap()),
                cfg_base_url: String::new(),
            },
            upload_limiter: RateLimiter::new(10, 60),
        };
        let server = tokio::spawn(async move { axum::serve(socket, upstream).await.unwrap() });
        let request = |username: &str| {
            Json(LoginRequest {
                username: username.into(),
                password: "fixture".into(),
            })
        };

        let output = login(State(state.clone()), request("ok"))
            .await
            .unwrap()
            .into_response();
        assert_eq!(output.headers()[header::CACHE_CONTROL], "no-store");
        let decoded: serde_json::Value = serde_json::from_slice(
            &axum::body::to_bytes(output.into_body(), 4096)
                .await
                .unwrap(),
        )
        .unwrap();
        assert_eq!(decoded, json!({ "token": expected, "expires_at": exp }));

        match login(State(state.clone()), request("unavailable")).await {
            Err((code, Json(body))) => {
                assert_eq!(code, StatusCode::BAD_GATEWAY);
                assert_eq!(body, json!({ "error": "统一鉴权服务暂不可用" }));
            }
            Ok(_) => panic!("unavailable control must not return a session"),
        }
        match login(State(state), request("denied")).await {
            Err((code, _)) => assert_eq!(code, StatusCode::UNAUTHORIZED),
            Ok(_) => panic!("invalid credentials must not return a session"),
        }
        server.abort();
    }
}
