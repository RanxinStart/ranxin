use std::{
    future::Future,
    path::PathBuf,
    pin::Pin,
    sync::{Arc, Mutex},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{
    body::Body,
    http::{header, Method, Request, StatusCode},
    routing::post,
    Json, Router,
};
use http_body_util::BodyExt;
use jsonwebtoken::{encode, Algorithm, EncodingKey, Header};
use ranxin_memory_server::{
    config::Config,
    embedder::{Embedder, LocalEmbedder},
    error::AppError,
    llm::FactExtractor,
    modules::auth::service::AuthService,
    router,
    state::AppState,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;

const SECRET: &str = "synthetic-memory-route-signing-key-not-a-production-secret";

struct UnusedEmbedder;
impl Embedder for UnusedEmbedder {
    fn embed(
        &self,
        _: Vec<String>,
    ) -> Pin<Box<dyn Future<Output = Result<Vec<Vec<f32>>, AppError>> + Send + '_>> {
        Box::pin(async { panic!("this route must not invoke embeddings") })
    }
}

struct UnusedFacts;
impl FactExtractor for UnusedFacts {
    fn extract(&self, _: String) -> Pin<Box<dyn Future<Output = Vec<String>> + Send + '_>> {
        Box::pin(async { panic!("this route must not invoke the LLM") })
    }
}

fn config(control_url: String) -> Config {
    Config {
        port: 0,
        jwt_secret: SECRET.into(),
        jwt_issuer: "ranxin-control".into(),
        control_url,
        trusted_proxy_ips: Vec::new(),
        postgres_host: "127.0.0.1".into(),
        postgres_port: 1,
        postgres_user: "unused-route-test".into(),
        postgres_password: "synthetic-only".into(),
        postgres_db: "db_ranxin_memory_test".into(),
        llm_key: String::new(),
        llm_url: "http://127.0.0.1:1".into(),
        model_dir: PathBuf::from("unused-model-cache"),
        build_time: "synthetic-build-time".into(),
    }
}

fn app(control_url: String) -> Router {
    let config = Arc::new(config(control_url));
    let state = AppState {
        pool: PgPoolOptions::new()
            .acquire_timeout(Duration::from_millis(100))
            .connect_lazy("postgres://unused:synthetic-only@127.0.0.1:1/db_ranxin_memory_test")
            .unwrap(),
        auth: Arc::new(AuthService::new(&config).unwrap()),
        embedder: Arc::new(UnusedEmbedder),
        facts: Arc::new(UnusedFacts),
        config,
    };
    router::app(state)
}

fn jwt(expired: bool) -> String {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_secs();
    encode(
        &Header::new(Algorithm::HS256),
        &json!({
            "sub":"route-test-user", "user_id":42, "iss":"ranxin-control",
            "exp":if expired { now-3600 } else { now+3600 }
        }),
        &EncodingKey::from_secret(SECRET.as_bytes()),
    )
    .unwrap()
}

async fn response(app: Router, request: Request<Body>) -> (StatusCode, Value) {
    let response = app.oneshot(request).await.unwrap();
    let status = response.status();
    assert_eq!(
        response.headers().get(header::CONTENT_TYPE).unwrap(),
        "application/json"
    );
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let body = serde_json::from_slice(&bytes).unwrap();
    (status, body)
}

fn request(method: Method, uri: &str, body: &str, bearer: Option<&str>) -> Request<Body> {
    let mut request = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(token) = bearer {
        request = request.header(header::AUTHORIZATION, format!("Bearer {token}"));
    }
    request.body(Body::from(body.to_owned())).unwrap()
}

#[tokio::test]
async fn public_metadata_and_authenticated_policies_preserve_json_contracts() {
    let app = app("http://127.0.0.1:1".into());
    let (status, version) =
        response(app.clone(), request(Method::GET, "/api/version", "", None)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(version["server"], "ranxin-agent-memory");
    assert_eq!(version["version"], env!("CARGO_PKG_VERSION"));
    assert_eq!(version["build_time"], "synthetic-build-time");
    let (status, test) = response(app.clone(), request(Method::GET, "/api/test", "", None)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(test["status"], "ok");
    assert_eq!(test["endpoints"]["public"], json!(["/health", "/api/test"]));
    let token = jwt(false);
    let (status, policies) =
        response(app, request(Method::GET, "/api/policies", "", Some(&token))).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(policies.as_object().unwrap().len(), 6);
    assert_eq!(policies["design_philosophy"]["system_inject"], true);
    assert_eq!(policies["episodic_memory"]["decay"]["half_life_days"], 7);
}

#[tokio::test]
async fn every_protected_method_path_rejects_missing_credentials_before_external_work() {
    let app = app("http://127.0.0.1:1".into());
    let id = "fd52cd1c-3c91-4b74-a93e-0be5d4e8a18b";
    let cases = [
        (Method::GET, "/api/policies".into()),
        (Method::POST, "/api/auth/verify".into()),
        (Method::POST, "/api/memories".into()),
        (Method::GET, "/api/memories".into()),
        (Method::DELETE, "/api/memories".into()),
        (Method::POST, "/api/memories/test".into()),
        (Method::GET, "/api/memories/search?q=rust".into()),
        (Method::POST, format!("/api/memories/{id}/feedback")),
        (Method::DELETE, format!("/api/memories/{id}")),
        (Method::POST, "/api/memories/philosophy".into()),
        (Method::POST, "/api/memories/decision".into()),
        (Method::POST, "/api/memories/episodic".into()),
        (Method::GET, "/api/projects".into()),
        (Method::POST, "/api/projects".into()),
        (Method::DELETE, "/api/projects/test".into()),
        (Method::POST, "/api/projects/test/documents".into()),
        (Method::GET, "/api/projects/test/documents".into()),
        (Method::POST, "/api/projects/test/search".into()),
        (Method::DELETE, format!("/api/projects/test/documents/{id}")),
        (Method::GET, format!("/api/projects/test/documents/{id}")),
    ];
    for (method, uri) in cases {
        let (status, body) = response(app.clone(), request(method.clone(), &uri, "{}", None)).await;
        assert_eq!(status, StatusCode::UNAUTHORIZED, "{method} {uri}: {body}");
        assert!(body["detail"].is_string(), "{method} {uri}: {body}");
    }
}

#[tokio::test]
async fn bearer_verification_rejects_invalid_and_expired_tokens() {
    let app = app("http://127.0.0.1:1".into());
    let expired = jwt(true);
    for token in ["invalid-token", expired.as_str()] {
        let (status, body) = response(
            app.clone(),
            request(Method::POST, "/api/auth/verify", "{}", Some(token)),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert!(body["detail"].is_string());
    }
    let token = jwt(false);
    let (status, body) = response(
        app,
        request(Method::POST, "/api/auth/verify", "{}", Some(&token)),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(body, json!({"status":"ok","message":"Token is valid"}));
}

#[tokio::test]
async fn malformed_requests_and_router_rejections_use_detail_envelopes() {
    let app = app("http://127.0.0.1:1".into());
    let token = jwt(false);
    for (method, uri, body, expected) in [
        (
            Method::POST,
            "/api/memories",
            "{",
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            Method::GET,
            "/api/memories?limit=not-a-number",
            "",
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            Method::DELETE,
            "/api/memories/not-a-uuid",
            "",
            StatusCode::BAD_REQUEST,
        ),
        (Method::POST, "/api/memories", "{}", StatusCode::BAD_REQUEST),
        (
            Method::POST,
            "/api/memories/decision",
            "{}",
            StatusCode::BAD_REQUEST,
        ),
        (
            Method::POST,
            "/api/auth/login",
            "{",
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (
            Method::POST,
            "/api/test",
            "{}",
            StatusCode::METHOD_NOT_ALLOWED,
        ),
        (Method::GET, "/not-a-route", "", StatusCode::NOT_FOUND),
    ] {
        let (status, value) = response(
            app.clone(),
            request(method.clone(), uri, body, Some(&token)),
        )
        .await;
        assert_eq!(status, expected, "{method} {uri}: {value}");
        assert!(value["detail"].is_string(), "{method} {uri}: {value}");
    }
}

#[tokio::test]
async fn large_documents_have_an_explicit_limit_and_correct_detail_status() {
    let app = app("http://127.0.0.1:1".into());
    let token = jwt(false);
    let large = json!({"decision":"","metadata":{"note":"x".repeat(3*1024*1024)}}).to_string();
    let (status, body) = response(
        app.clone(),
        request(Method::POST, "/api/memories/decision", &large, Some(&token)),
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(body["detail"], "decision is required");
    let oversized = json!({"decision":"","metadata":{"note":"x".repeat(16*1024*1024)}}).to_string();
    let (status, body) = response(
        app,
        request(
            Method::POST,
            "/api/memories/decision",
            &oversized,
            Some(&token),
        ),
    )
    .await;
    assert_eq!(status, StatusCode::PAYLOAD_TOO_LARGE);
    assert!(body["detail"].as_str().unwrap().contains("16 MiB"));
}

#[tokio::test]
async fn delegation_uses_original_nested_path_and_rejection_never_falls_back() {
    let seen = Arc::new(Mutex::new(Vec::<Value>::new()));
    let observations = seen.clone();
    let mock = Router::new().route(
        "/api/mcp/backend/verify",
        post(move |Json(body): Json<Value>| {
            let observations = observations.clone();
            async move {
                observations.lock().unwrap().push(body.clone());
                if body["token"] == "valid-delegation" {
                    Json(json!({"active":true,"sub":"delegated-user","user_id":42,"client_id":"local-client"}))
                } else {
                    Json(json!({"active":false}))
                }
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let server = tokio::spawn(async move { axum::serve(listener, mock).await.unwrap() });
    let app = app(format!("http://{address}"));
    let token = jwt(false);
    for (delegation, expected) in [
        ("valid-delegation", StatusCode::OK),
        ("revoked-delegation", StatusCode::UNAUTHORIZED),
        ("", StatusCode::UNAUTHORIZED),
    ] {
        let mut request = request(Method::GET, "/api/policies?unused=1", "", Some(&token));
        request
            .headers_mut()
            .insert("x-api-key", "must-not-be-used".parse().unwrap());
        request
            .headers_mut()
            .insert("x-mcp-delegation", delegation.parse().unwrap());
        let (status, body) = response(app.clone(), request).await;
        assert_eq!(status, expected, "{delegation}: {body}");
        if status != StatusCode::OK {
            assert!(body["detail"].is_string());
        }
    }
    let requests = seen.lock().unwrap();
    assert_eq!(requests.len(), 2);
    for request in requests.iter() {
        assert_eq!(request["backend"], "memory");
        assert_eq!(request["method"], "GET");
        assert_eq!(request["path"], "/api/policies");
    }
    server.abort();
}

#[tokio::test]
async fn policies_share_the_sixty_request_route_budget() {
    let app = app("http://127.0.0.1:1".into());
    let token = jwt(false);
    for attempt in 0..61 {
        let (status, body) = response(
            app.clone(),
            request(Method::GET, "/api/policies", "", Some(&token)),
        )
        .await;
        if attempt < 60 {
            assert_eq!(status, StatusCode::OK, "request {attempt}: {body}");
        } else {
            assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
            assert!(body["detail"].is_string());
        }
    }
}

#[tokio::test]
async fn different_memory_ids_share_the_delete_route_budget() {
    let app = app("http://127.0.0.1:1".into());
    for attempt in 0..61u128 {
        let id = uuid::Uuid::from_u128(attempt + 1);
        let (status, body) = response(
            app.clone(),
            request(Method::DELETE, &format!("/api/memories/{id}"), "", None),
        )
        .await;
        let expected = if attempt < 60 {
            StatusCode::UNAUTHORIZED
        } else {
            StatusCode::TOO_MANY_REQUESTS
        };
        assert_eq!(status, expected, "request {attempt}: {body}");
        assert!(body["detail"].is_string());
    }
}

#[tokio::test]
async fn unmatched_paths_do_not_consume_known_route_capacity() {
    let app = app("http://127.0.0.1:1".into());
    for id in 0..8193 {
        let result = app
            .clone()
            .oneshot(request(
                Method::GET,
                &format!("/missing-route-{id}"),
                "",
                None,
            ))
            .await
            .unwrap();
        assert_eq!(result.status(), StatusCode::NOT_FOUND, "path {id}");
    }
    let token = jwt(false);
    let (status, _) = response(
        app.clone(),
        request(Method::GET, "/api/policies", "", Some(&token)),
    )
    .await;
    assert_eq!(status, StatusCode::OK);
    let (status, body) = response(app, request(Method::GET, "/api/memories", "", None)).await;
    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert!(body["detail"].is_string());
}

#[tokio::test]
async fn health_preflight_is_not_rate_limited_or_sent_to_the_database() {
    let app = app("http://127.0.0.1:1".into());
    for attempt in 0..130 {
        let mut request = request(Method::OPTIONS, "/health", "", None);
        request
            .headers_mut()
            .insert(header::ORIGIN, "http://localhost:4311".parse().unwrap());
        request.headers_mut().insert(
            header::ACCESS_CONTROL_REQUEST_METHOD,
            "GET".parse().unwrap(),
        );
        let result = app.clone().oneshot(request).await.unwrap();
        assert_eq!(result.status(), StatusCode::OK, "preflight {attempt}");
        assert_eq!(
            result
                .headers()
                .get(header::ACCESS_CONTROL_ALLOW_ORIGIN)
                .unwrap(),
            "*"
        );
    }
}

#[tokio::test]
#[ignore = "Requires MEMORY_TEST_MODEL_DIR pointing to the original local BGE ONNX/tokenizer cache; does not download model files"]
async fn original_model_has_finite_normalized_repeatable_512_dimension_embeddings() {
    let mut config = config("http://127.0.0.1:1".into());
    config.model_dir = PathBuf::from(
        std::env::var_os("MEMORY_TEST_MODEL_DIR").expect("Set MEMORY_TEST_MODEL_DIR explicitly"),
    );
    let embedder = LocalEmbedder::load(&config).await.unwrap();
    let texts = vec![
        "我喜欢使用 Rust 编写后端服务".to_owned(),
        "今天在厨房准备晚餐".to_owned(),
        "我喜欢使用 Rust 编写后端服务".to_owned(),
    ];
    let vectors = embedder.embed(texts).await.unwrap();
    assert_eq!(vectors.len(), 3);
    for vector in &vectors {
        assert_eq!(vector.len(), 512);
        assert!(vector.iter().all(|v| v.is_finite()));
        let norm = vector.iter().map(|v| v * v).sum::<f32>().sqrt();
        assert!((norm - 1.0).abs() < 1e-3);
    }
    let cosine = |a: &[f32], b: &[f32]| {
        a.iter().zip(b).map(|(x, y)| x * y).sum::<f32>()
            / (a.iter().map(|x| x * x).sum::<f32>().sqrt()
                * b.iter().map(|x| x * x).sum::<f32>().sqrt())
    };
    assert!(cosine(&vectors[0], &vectors[2]) > 0.99999);
    assert!(cosine(&vectors[0], &vectors[2]) > cosine(&vectors[0], &vectors[1]));
}
