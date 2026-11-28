use std::{
    collections::HashMap,
    sync::Mutex,
    time::{Duration, Instant},
};

use axum::http::{HeaderMap, StatusCode};
use jsonwebtoken::{decode, errors::ErrorKind, Algorithm, DecodingKey, Validation};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use super::{
    model::{AuthIdentity, Claims, LoginRequest, LoginResponse},
    rate_limiter::RateLimiter,
};
use crate::{config::Config, error::AppError};

const CACHE_TTL: Duration = Duration::from_secs(60);
const CACHE_CAPACITY: usize = 1024;

struct CachedIdentity {
    identity: AuthIdentity,
    expires: Instant,
}

pub struct AuthService {
    client: reqwest::Client,
    control_url: String,
    jwt_secret: String,
    jwt_issuer: String,
    cache: Mutex<HashMap<[u8; 32], CachedIdentity>>,
    login_limits: RateLimiter,
}

impl AuthService {
    pub fn new(config: &Config) -> Result<Self, AppError> {
        Self::from_parts(&config.control_url, &config.jwt_secret, &config.jwt_issuer)
    }

    fn from_parts(control_url: &str, jwt_secret: &str, jwt_issuer: &str) -> Result<Self, AppError> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| AppError::internal())?;
        Ok(Self {
            client,
            control_url: control_url.trim_end_matches('/').into(),
            jwt_secret: jwt_secret.into(),
            jwt_issuer: jwt_issuer.into(),
            cache: Mutex::new(HashMap::new()),
            login_limits: RateLimiter::new(10, Duration::from_secs(60), 4096),
        })
    }

    pub fn validate_token(&self, token: &str) -> Result<AuthIdentity, AppError> {
        let mut validation = Validation::new(Algorithm::HS256);
        validation.leeway = 0;
        let claims = decode::<Claims>(
            token,
            &DecodingKey::from_secret(self.jwt_secret.as_bytes()),
            &validation,
        )
        .map_err(|error| {
            let message = if matches!(error.kind(), ErrorKind::ExpiredSignature) {
                "Token expired"
            } else {
                "Invalid token"
            };
            AppError::unauthorized(message)
        })?
        .claims;
        if claims.sub.trim().is_empty() {
            return Err(AppError::unauthorized("Missing token subject"));
        }
        if !self.jwt_issuer.is_empty()
            && claims
                .iss
                .as_deref()
                .is_some_and(|issuer| issuer != self.jwt_issuer)
        {
            return Err(AppError::unauthorized("Invalid issuer"));
        }
        Ok(AuthIdentity {
            label: claims.sub.clone(),
            subject: claims.sub,
            user_id: claims.user_id,
            client_id: None,
        })
    }

    pub fn bearer(&self, headers: &HeaderMap) -> Result<AuthIdentity, AppError> {
        let token = headers
            .get("authorization")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.strip_prefix("Bearer "))
            .filter(|v| !v.is_empty())
            .ok_or_else(|| AppError::unauthorized("Missing admin token"))?;
        self.validate_token(token)
    }

    pub async fn authorize(
        &self,
        headers: &HeaderMap,
        method: &str,
        path: &str,
    ) -> Result<AuthIdentity, AppError> {
        if headers.contains_key("x-mcp-delegation") {
            let token = header_value(headers, "x-mcp-delegation")?;
            return self.delegation(token, method, path).await;
        }
        if headers.contains_key("x-api-key") {
            return self.api_key(header_value(headers, "x-api-key")?).await;
        }
        self.bearer(headers)
    }

    async fn delegation(
        &self,
        token: &str,
        method: &str,
        path: &str,
    ) -> Result<AuthIdentity, AppError> {
        let response = self
            .client
            .post(format!("{}/internal/agent/memory/verify", self.control_url))
            .json(&json!({"token":token,"backend":"memory","method":method,"path":path}))
            .send()
            .await
            .map_err(|_| AppError::unauthorized("Authorization unavailable"))?;
        if !response.status().is_success() {
            return Err(AppError::unauthorized("Delegation rejected"));
        }
        let value: Value = response
            .json()
            .await
            .map_err(|_| AppError::unauthorized("Invalid authorization response"))?;
        if value.get("active").and_then(Value::as_bool) != Some(true) {
            return Err(AppError::unauthorized("Delegation rejected"));
        }
        let subject = value
            .get("sub")
            .and_then(Value::as_str)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| AppError::unauthorized("Invalid authorization identity"))?
            .to_owned();
        Ok(AuthIdentity {
            label: subject.clone(),
            subject,
            user_id: value.get("user_id").and_then(Value::as_i64).unwrap_or(0),
            client_id: value
                .get("client_id")
                .and_then(Value::as_str)
                .map(str::to_owned),
        })
    }

    async fn api_key(&self, key: &str) -> Result<AuthIdentity, AppError> {
        let digest: [u8; 32] = Sha256::digest(key.as_bytes()).into();
        let now = Instant::now();
        {
            let mut cache = self.cache.lock().map_err(|_| AppError::internal())?;
            cache.retain(|_, entry| entry.expires > now);
            if let Some(entry) = cache.get(&digest) {
                return Ok(entry.identity.clone());
            }
        }
        let response = self
            .client
            .post(format!("{}/api/api-keys/verify", self.control_url))
            .json(&json!({"api_key":key}))
            .send()
            .await
            .map_err(|_| AppError::unauthorized("Authorization unavailable"))?;
        if !response.status().is_success() {
            return Err(AppError::unauthorized("Invalid API key"));
        }
        let body: Value = response
            .json()
            .await
            .map_err(|_| AppError::unauthorized("Invalid authorization response"))?;
        if body["data"]["valid"].as_bool() != Some(true) {
            return Err(AppError::unauthorized("Invalid API key"));
        }
        let name = body["data"]["client_name"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or("api_key")
            .to_owned();
        let identity = AuthIdentity {
            label: name.clone(),
            subject: name,
            user_id: 0,
            client_id: None,
        };
        let mut cache = self.cache.lock().map_err(|_| AppError::internal())?;
        let now = Instant::now();
        cache.retain(|_, entry| entry.expires > now);
        if cache.len() < CACHE_CAPACITY {
            cache.insert(
                digest,
                CachedIdentity {
                    identity: identity.clone(),
                    expires: now + CACHE_TTL,
                },
            );
        }
        Ok(identity)
    }

    pub async fn login(&self, ip: &str, request: &LoginRequest) -> Result<LoginResponse, AppError> {
        if request.username.trim().is_empty() || request.password.is_empty() {
            return Err(AppError::bad_request("username and password are required"));
        }
        if !self
            .login_limits
            .allow(format!("{}:{}", ip, request.username))
        {
            return Err(AppError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "Too many login attempts",
            ));
        }
        let response = self
            .client
            .post(format!("{}/api/auth/login", self.control_url))
            .header("x-forwarded-for", ip)
            .json(&json!({"username":request.username,"password":request.password}))
            .send()
            .await
            .map_err(|_| AppError::unavailable("Unified authentication service unavailable"))?;
        if response.status() == StatusCode::TOO_MANY_REQUESTS {
            return Err(AppError::new(
                StatusCode::TOO_MANY_REQUESTS,
                "Too many login attempts",
            ));
        }
        if response.status().is_server_error() {
            return Err(AppError::unavailable(
                "Unified authentication service unavailable",
            ));
        }
        if !response.status().is_success() {
            return Err(AppError::unauthorized("Invalid credentials"));
        }
        let token = extract_token(response.headers())
            .ok_or_else(|| AppError::unavailable("Unified authentication returned no token"))?;
        self.validate_token(&token).map_err(|_| {
            AppError::unavailable("Unified authentication returned an invalid token")
        })?;
        tracing::info!(
            action = "login",
            outcome = "accepted",
            "Authentication audit"
        );
        Ok(LoginResponse { token })
    }
}

fn header_value<'a>(headers: &'a HeaderMap, name: &str) -> Result<&'a str, AppError> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .filter(|value| !value.is_empty())
        .ok_or_else(|| AppError::unauthorized("Invalid authentication header"))
}

fn extract_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(reqwest::header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .filter_map(|value| value.split(';').next()?.trim().strip_prefix("auth_token="))
        .find(|value| !value.is_empty())
        .map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{extract::State, response::IntoResponse, routing::post, Json, Router};
    use jsonwebtoken::{encode, EncodingKey, Header};
    use std::{
        sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        },
        time::{SystemTime, UNIX_EPOCH},
    };

    const SECRET: &str = "synthetic-memory-test-signing-secret";

    #[derive(Default)]
    struct MockState {
        key_calls: AtomicUsize,
        delegation_calls: AtomicUsize,
        login_calls: AtomicUsize,
        login_status: AtomicUsize,
        observed: Mutex<Vec<Value>>,
    }

    struct MockControl {
        url: String,
        state: Arc<MockState>,
        task: tokio::task::JoinHandle<()>,
    }

    impl Drop for MockControl {
        fn drop(&mut self) {
            self.task.abort();
        }
    }

    fn token(sub: &str, expires: u64, issuer: Option<&str>, secret: &str) -> String {
        encode(
            &Header::new(Algorithm::HS256),
            &Claims {
                sub: sub.into(),
                exp: expires,
                user_id: 42,
                iss: issuer.map(str::to_owned),
            },
            &EncodingKey::from_secret(secret.as_bytes()),
        )
        .unwrap()
    }

    fn now() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_secs()
    }

    async fn mock_control() -> MockControl {
        async fn delegation(
            State(state): State<Arc<MockState>>,
            Json(value): Json<Value>,
        ) -> impl IntoResponse {
            state.delegation_calls.fetch_add(1, Ordering::SeqCst);
            state.observed.lock().unwrap().push(value.clone());
            match value["token"].as_str().unwrap_or("") {
                "revoked" => Json(json!({"active":false})),
                "missing-subject" => Json(json!({"active":true})),
                subject => Json(
                    json!({"active":true,"sub":subject,"user_id":42,"client_id":"test-client"}),
                ),
            }
        }
        async fn key(
            State(state): State<Arc<MockState>>,
            Json(value): Json<Value>,
        ) -> impl IntoResponse {
            state.key_calls.fetch_add(1, Ordering::SeqCst);
            Json(
                json!({"success":true,"data":{"valid":value["api_key"]=="valid-key","client_name":"test-client"}}),
            )
        }
        async fn login(State(state): State<Arc<MockState>>) -> axum::response::Response {
            state.login_calls.fetch_add(1, Ordering::SeqCst);
            let status = state.login_status.load(Ordering::SeqCst);
            if status != 0 {
                return StatusCode::from_u16(status as u16).unwrap().into_response();
            }
            let cookie = format!(
                "auth_token={}; Path=/; HttpOnly",
                token("test-user", now() + 300, Some("ranxin-control"), SECRET)
            );
            ([("set-cookie", cookie)], Json(json!({"success":true}))).into_response()
        }
        let state = Arc::new(MockState::default());
        let app = Router::new()
            .route("/internal/agent/memory/verify", post(delegation))
            .route("/api/api-keys/verify", post(key))
            .route("/api/auth/login", post(login))
            .with_state(state.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let task = tokio::spawn(async move {
            axum::serve(listener, app).await.unwrap();
        });
        MockControl { url, state, task }
    }

    fn service(url: &str) -> AuthService {
        AuthService::from_parts(url, SECRET, "ranxin-control").unwrap()
    }

    #[test]
    fn jwt_accepts_compatible_claims_and_rejects_expiry_signature_and_issuer() {
        let auth = service("http://127.0.0.1:1");
        let valid = token("user", now() + 300, Some("ranxin-control"), SECRET);
        assert_eq!(auth.validate_token(&valid).unwrap().subject, "user");
        assert!(auth
            .validate_token(&token("user", now() + 300, None, SECRET))
            .is_ok());
        for bad in [
            token("user", now() - 5, Some("ranxin-control"), SECRET),
            token("user", now() + 300, Some("other"), SECRET),
            token("user", now() + 300, Some("ranxin-control"), "wrong-secret"),
            token("", now() + 300, Some("ranxin-control"), SECRET),
            "not-a-token".into(),
        ] {
            assert_eq!(
                auth.validate_token(&bad).unwrap_err().status,
                StatusCode::UNAUTHORIZED
            );
        }
    }

    #[tokio::test]
    async fn delegated_identity_remains_request_local_under_concurrency() {
        let control = mock_control().await;
        let auth = Arc::new(service(&control.url));
        let mut tasks = Vec::new();
        for i in 0..32 {
            let auth = auth.clone();
            tasks.push(tokio::spawn(async move {
                let mut headers = HeaderMap::new();
                let expected = format!("subject-{i}");
                headers.insert("x-mcp-delegation", expected.parse().unwrap());
                headers.insert("x-api-key", "valid-key".parse().unwrap());
                let identity = auth
                    .authorize(&headers, "POST", "/api/memories")
                    .await
                    .unwrap();
                assert_eq!(identity.subject, expected);
                assert_eq!(identity.label, expected);
                assert_eq!(identity.user_id, 42);
                assert_eq!(identity.client_id.as_deref(), Some("test-client"));
            }));
        }
        for task in tasks {
            task.await.unwrap();
        }
        assert_eq!(control.state.delegation_calls.load(Ordering::SeqCst), 32);
        assert_eq!(control.state.key_calls.load(Ordering::SeqCst), 0);
        for request in control.state.observed.lock().unwrap().iter() {
            assert_eq!(request["backend"], "memory");
            assert_eq!(request["path"], "/api/memories");
            assert_eq!(request["method"], "POST");
        }
    }

    #[tokio::test]
    async fn invalid_delegation_never_falls_back_to_valid_key_or_bearer() {
        let control = mock_control().await;
        let auth = service(&control.url);
        let valid = token("user", now() + 300, Some("ranxin-control"), SECRET);
        for delegation in ["revoked", "missing-subject", ""] {
            let mut headers = HeaderMap::new();
            headers.insert("x-mcp-delegation", delegation.parse().unwrap());
            headers.insert("x-api-key", "valid-key".parse().unwrap());
            headers.insert("authorization", format!("Bearer {valid}").parse().unwrap());
            assert_eq!(
                auth.authorize(&headers, "GET", "/api/memories")
                    .await
                    .unwrap_err()
                    .status,
                StatusCode::UNAUTHORIZED
            );
        }
        assert_eq!(control.state.key_calls.load(Ordering::SeqCst), 0);
    }

    #[tokio::test]
    async fn control_unavailable_rejects_delegation_and_login_without_local_fallback() {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let auth = service(&url);
        let mut headers = HeaderMap::new();
        headers.insert("x-mcp-delegation", "caller".parse().unwrap());
        assert_eq!(
            auth.authorize(&headers, "GET", "/api/memories")
                .await
                .unwrap_err()
                .status,
            StatusCode::UNAUTHORIZED
        );
        let request = LoginRequest {
            username: "user".into(),
            password: "synthetic-only".into(),
        };
        assert_eq!(
            auth.login("127.0.0.1", &request)
                .await
                .err()
                .unwrap()
                .status,
            StatusCode::SERVICE_UNAVAILABLE
        );
    }

    #[tokio::test]
    async fn api_keys_have_positive_bounded_expiring_cache_and_invalid_keys_never_fall_back() {
        let control = mock_control().await;
        let auth = service(&control.url);
        let mut headers = HeaderMap::new();
        headers.insert("x-api-key", "valid-key".parse().unwrap());
        auth.authorize(&headers, "GET", "/api/memories")
            .await
            .unwrap();
        auth.authorize(&headers, "GET", "/api/memories")
            .await
            .unwrap();
        assert_eq!(control.state.key_calls.load(Ordering::SeqCst), 1);
        {
            let mut cache = auth.cache.lock().unwrap();
            assert_eq!(cache.len(), 1);
            assert!(
                cache
                    .values()
                    .next()
                    .unwrap()
                    .expires
                    .duration_since(Instant::now())
                    <= CACHE_TTL
            );
            for entry in cache.values_mut() {
                entry.expires = Instant::now() - Duration::from_secs(1);
            }
        }
        auth.authorize(&headers, "GET", "/api/memories")
            .await
            .unwrap();
        assert_eq!(control.state.key_calls.load(Ordering::SeqCst), 2);
        headers.insert("x-api-key", "invalid".parse().unwrap());
        headers.insert(
            "authorization",
            format!("Bearer {}", token("user", now() + 300, None, SECRET))
                .parse()
                .unwrap(),
        );
        assert_eq!(
            auth.authorize(&headers, "GET", "/api/memories")
                .await
                .unwrap_err()
                .status,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(auth.cache.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn login_returns_control_token_and_enforces_ip_username_limits() {
        let control = mock_control().await;
        let auth = service(&control.url);
        let request = LoginRequest {
            username: "user".into(),
            password: "synthetic-only".into(),
        };
        let login = auth.login("127.0.0.1", &request).await.unwrap();
        assert_eq!(
            auth.validate_token(&login.token).unwrap().subject,
            "test-user"
        );
        control.state.login_status.store(401, Ordering::SeqCst);
        for _ in 1..10 {
            assert_eq!(
                auth.login("127.0.0.1", &request)
                    .await
                    .err()
                    .unwrap()
                    .status,
                StatusCode::UNAUTHORIZED
            );
        }
        assert_eq!(
            auth.login("127.0.0.1", &request)
                .await
                .err()
                .unwrap()
                .status,
            StatusCode::TOO_MANY_REQUESTS
        );
        assert_eq!(control.state.login_calls.load(Ordering::SeqCst), 10);
        assert_eq!(
            auth.login("127.0.0.2", &request)
                .await
                .err()
                .unwrap()
                .status,
            StatusCode::UNAUTHORIZED
        );
        let other = LoginRequest {
            username: "other".into(),
            password: "synthetic-only".into(),
        };
        assert_eq!(
            auth.login("127.0.0.1", &other).await.err().unwrap().status,
            StatusCode::UNAUTHORIZED
        );
    }

    #[tokio::test]
    async fn upstream_rate_limit_and_outage_statuses_are_preserved() {
        let control = mock_control().await;
        let auth = service(&control.url);
        let request = LoginRequest {
            username: "user".into(),
            password: "synthetic-only".into(),
        };
        control.state.login_status.store(429, Ordering::SeqCst);
        assert_eq!(
            auth.login("127.0.0.1", &request)
                .await
                .err()
                .unwrap()
                .status,
            StatusCode::TOO_MANY_REQUESTS
        );
        control.state.login_status.store(503, Ordering::SeqCst);
        assert_eq!(
            auth.login("127.0.0.1", &request)
                .await
                .err()
                .unwrap()
                .status,
            StatusCode::SERVICE_UNAVAILABLE
        );
    }

    #[test]
    fn cookie_extraction_handles_multiple_headers_without_leaking_other_cookies() {
        let mut headers = HeaderMap::new();
        headers.append("set-cookie", "unrelated=one; Path=/".parse().unwrap());
        headers.append(
            "set-cookie",
            "auth_token=synthetic-only; Path=/; HttpOnly"
                .parse()
                .unwrap(),
        );
        assert_eq!(extract_token(&headers).as_deref(), Some("synthetic-only"));
    }
}
