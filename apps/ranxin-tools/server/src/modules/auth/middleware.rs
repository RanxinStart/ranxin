use axum::{
    extract::{Request, State},
    http::{Method, StatusCode},
    middleware::Next,
    response::Response,
};
use jsonwebtoken::{decode, Algorithm, DecodingKey, Validation};

use crate::AppState;

use super::model::{AuthClaims, CurrentUser};

/// 豁免仅开放读和配置中登记的登录；其余业务写入必须有有效 JWT。
pub async fn require_auth(
    state: State<AppState>,
    mut req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let path = req.uri().path();
    let read = matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    let login = req.method() == Method::POST && path == "/api/auth/login";
    if (read || login) && path_matches(path, &state.config.exempt_paths) {
        return Ok(next.run(req).await);
    }

    let public_read = read
        && !path_matches(path, &state.config.secured_paths)
        && state.config.public_apps.contains(&state.config.app_name);
    let identity = match resolve_current_user(&state, &req) {
        Some(user) => user,
        None if public_read => CurrentUser::Public,
        None => return Err(StatusCode::UNAUTHORIZED),
    };
    req.extensions_mut().insert(identity);
    Ok(next.run(req).await)
}

/// 路径匹配：判断请求路径是否命中规则列表。
///
/// 匹配语义（避免 `starts_with` 误伤边界，如 `/api/players` 误匹配 `/api/playersxxx`）：
/// - 规则以 `/` 结尾 → 前缀匹配（如 `/api/auth/` 匹配其下所有子路径）
/// - 规则以 `*` 结尾 → 前缀匹配（去 `*` 后前缀比对，如 `/api/auth/*`）
/// - 其他 → 精确匹配（如 `/api/health`）
fn path_matches(path: &str, rules: &[String]) -> bool {
    rules.iter().any(|rule| {
        if let Some(prefix) = rule.strip_suffix('/') {
            path == prefix || path.starts_with(rule)
        } else if let Some(prefix) = rule.strip_suffix('*') {
            path.starts_with(prefix)
        } else {
            path == rule
        }
    })
}

/// 从请求中解析当前用户身份。
///
/// 返回 `Some(CurrentUser::User)` 携带有效 JWT；缺失或校验失败返回 `None`（未登录）。
fn resolve_current_user(state: &AppState, req: &Request) -> Option<CurrentUser> {
    // 没有密钥就没有登录身份；写入与受保护的读取一律拒绝。
    if state.config.jwt_secret.is_empty() {
        return None;
    }

    // 优先从 Authorization: Bearer 提取 token
    let token =
        req.headers()
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .and_then(|s| s.strip_prefix("Bearer "))
            .map(|s| s.to_string())
            // 回退从 Cookie auth_token 提取
            .or_else(|| {
                req.headers()
                    .get("cookie")
                    .and_then(|v| v.to_str().ok())
                    .and_then(|cookie_header| {
                        cookie_header.split(';').map(|s| s.trim()).find_map(|part| {
                            part.strip_prefix("auth_token=").map(|s| s.to_string())
                        })
                    })
            });

    let token = token?;

    // 验证 JWT，成功返回真实用户身份
    let mut validation = Validation::new(Algorithm::HS256);
    validation.leeway = 0;
    decode::<AuthClaims>(
        &token,
        &DecodingKey::from_secret(state.config.jwt_secret.as_bytes()),
        &validation,
    )
    .ok()
    .map(|data| {
        let claims = data.claims;
        CurrentUser::User {
            user_id: claims.user_id,
            username: claims.sub,
            role: claims.role,
        }
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    use crate::{config::Config, modules::upload::limiter::RateLimiter};
    use axum::{
        extract::Extension,
        middleware,
        routing::{any, get, post},
        Router,
    };
    use jsonwebtoken::{encode, EncodingKey, Header};
    use std::{
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
        time::{SystemTime, UNIX_EPOCH},
    };

    #[tokio::test]
    async fn public_reads_authenticated_writes_and_separate_admin() {
        // Synthetic identities and an in-memory write counter: no production data or control login.
        let secret = uuid::Uuid::new_v4().to_string();
        let config = Config {
            database_url: String::new(),
            cos_secret_id: String::new(),
            cos_secret_key: String::new(),
            cos_bucket: String::new(),
            cos_region: String::new(),
            cos_custom_domain: None,
            app_name: "tools".into(),
            public_apps: vec!["tools".into()],
            exempt_paths: vec!["/api/auth/login".into(), "/cfg/".into()],
            secured_paths: vec!["/api/cfg/".into()],
            jwt_secret: secret.clone(),
            control_url: String::new(),
            cfg_base_url: String::new(),
        };
        let state = AppState {
            db_pool: sqlx::postgres::PgPoolOptions::new()
                .connect_lazy("postgres://localhost/test")
                .unwrap(),
            config,
            upload_limiter: RateLimiter::new(10, 60),
        };
        let writes = Arc::new(AtomicUsize::new(0));
        let counted = writes.clone();
        let sample = any(
            move |method: Method, Extension(user): Extension<CurrentUser>| {
                let counter = counted.clone();
                async move {
                    if !matches!(method, Method::GET | Method::HEAD | Method::OPTIONS) {
                        assert!(matches!(user, CurrentUser::User { .. }));
                        counter.fetch_add(1, Ordering::SeqCst);
                    }
                    StatusCode::OK
                }
            },
        );
        let app = Router::new()
            .route("/api/memos", sample.clone())
            .route("/api/uploads/image", sample.clone())
            .route("/api/cfg/configs", sample)
            .route("/api/auth/login", post(|| async { StatusCode::OK }))
            .route("/cfg/example", get(|| async { StatusCode::OK }))
            .layer(middleware::from_fn_with_state(state, require_auth));
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let server = tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        let client = reqwest::Client::new();
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs() as usize;
        let token = |exp| {
            encode(
                &Header::default(),
                &AuthClaims {
                    sub: "test".into(),
                    user_id: 1,
                    role: "user".into(),
                    exp,
                    iss: String::new(),
                    jti: String::new(),
                },
                &EncodingKey::from_secret(secret.as_bytes()),
            )
            .unwrap()
        };
        let valid = token(now + 300);
        for method in [Method::GET, Method::HEAD, Method::OPTIONS] {
            assert_eq!(
                client
                    .request(method, format!("{base}/api/memos"))
                    .send()
                    .await
                    .unwrap()
                    .status(),
                200
            );
        }
        for method in [Method::POST, Method::PUT, Method::PATCH, Method::DELETE] {
            assert_eq!(
                client
                    .request(method.clone(), format!("{base}/api/memos"))
                    .send()
                    .await
                    .unwrap()
                    .status(),
                401
            );
            assert_eq!(
                client
                    .request(method, format!("{base}/api/memos"))
                    .bearer_auth(&valid)
                    .send()
                    .await
                    .unwrap()
                    .status(),
                200
            );
        }
        assert_eq!(
            client
                .post(format!("{base}/api/uploads/image"))
                .send()
                .await
                .unwrap()
                .status(),
            401
        );
        assert_eq!(
            client
                .post(format!("{base}/api/memos"))
                .bearer_auth(token(now - 5))
                .send()
                .await
                .unwrap()
                .status(),
            401
        );
        assert_eq!(
            client
                .post(format!("{base}/api/memos"))
                .bearer_auth("invalid")
                .send()
                .await
                .unwrap()
                .status(),
            401
        );
        assert_eq!(
            client
                .get(format!("{base}/api/cfg/configs"))
                .send()
                .await
                .unwrap()
                .status(),
            401
        );
        assert_eq!(
            client
                .get(format!("{base}/api/cfg/configs"))
                .header("cookie", format!("auth_token={valid}"))
                .send()
                .await
                .unwrap()
                .status(),
            200
        );
        assert_eq!(
            client
                .post(format!("{base}/api/auth/login"))
                .send()
                .await
                .unwrap()
                .status(),
            200
        );
        assert_eq!(
            client
                .get(format!("{base}/cfg/example"))
                .send()
                .await
                .unwrap()
                .status(),
            200
        );
        assert_eq!(writes.load(Ordering::SeqCst), 4);
        server.abort();
    }
}
