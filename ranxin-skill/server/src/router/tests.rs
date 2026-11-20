use super::*;
use crate::config::{Config, Review};
use axum::{
    body::{to_bytes, Body, Bytes},
    extract::{Path, State},
    http::{header, Method, Request, StatusCode},
    response::{IntoResponse, Response},
    routing::post,
    Json,
};
use ranxin_skill::package::{from_folder, sha256};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use std::{collections::HashMap, sync::Arc};
use tokio::sync::{Mutex, Semaphore};
use tower::ServiceExt;
use uuid::Uuid;

const TEST_SIGNING_KEY: &str = "isolated-test-signing-key";

fn token(role: &str) -> String {
    jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &json!({
            "sub": role, "role": role, "user_id": 1,
            "iss": "test-control", "jti": Uuid::new_v4(),
            "exp": chrono::Utc::now().timestamp() + 900
        }),
        &jsonwebtoken::EncodingKey::from_secret(TEST_SIGNING_KEY.as_bytes()),
    )
    .unwrap()
}

type Objects = Arc<Mutex<HashMap<Uuid, Bytes>>>;

async fn fixture() -> (String, tokio::task::JoinHandle<()>) {
    let app = Router::new()
        .route(
            "/api/auth/verify",
            get(|| async { Json(json!({"data":{"valid":true}})) }),
        )
        .route(
            "/review",
            post(|| async { Json(json!({"choices":[{"message":{"content":"Test review"}}]})) }),
        )
        .route(
            "/internal/files/skill",
            post(|State(objects): State<Objects>, bytes: Bytes| async move {
                let id = Uuid::new_v4();
                let digest = sha256(&bytes);
                objects.lock().await.insert(id, bytes);
                Json(json!({"id": id, "sha256": digest}))
            }),
        )
        .route(
            "/internal/files/skill/{id}",
            get(
                |State(objects): State<Objects>, Path(id): Path<Uuid>| async move {
                    objects
                        .lock()
                        .await
                        .get(&id)
                        .cloned()
                        .map(IntoResponse::into_response)
                        .unwrap_or_else(|| StatusCode::NOT_FOUND.into_response())
                },
            ),
        )
        .route(
            "/api/mcp/backend/verify",
            post(|Json(request): Json<Value>| async move {
                assert_eq!(request["backend"], "skill");
                assert!(matches!(request["method"].as_str(), Some("PUT" | "GET")));
                Json(json!({
                    "active": true, "user_id": 1, "role": "admin",
                    "resource": "https://skill.ranxin.cc/mcp"
                }))
            }),
        )
        .with_state(Objects::default());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let server = tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    (format!("http://{address}"), server)
}

pub(super) fn config(control_url: String) -> Config {
    Config {
        database_url: String::new(),
        file_token: "test".into(),
        jwt_secret: TEST_SIGNING_KEY.into(),
        jwt_issuer: "test-control".into(),
        oauth_issuer: "https://control.example.org".into(),
        policy: toml::from_str(include_str!("../../../auth-policy.toml")).unwrap(),
        review: Some(Review {
            endpoint: format!("{control_url}/review"),
            key: "test".into(),
            model: "test".into(),
        }),
        control_url,
    }
}

async fn request(
    app: &Router,
    method: Method,
    path: &str,
    token: Option<&str>,
    kind: &str,
    body: impl Into<Body>,
) -> Response {
    let mut request = Request::builder()
        .method(method)
        .uri(path)
        .header(header::CONTENT_TYPE, kind);
    if let Some(value) = token {
        // Browser operations use the same-origin cookie.
        request = request.header(header::COOKIE, format!("auth_token={value}"));
    }
    app.clone()
        .oneshot(request.body(body.into()).unwrap())
        .await
        .unwrap()
}

async fn data(response: Response) -> Value {
    let status = response.status();
    let body = to_bytes(response.into_body(), 1024 * 1024).await.unwrap();
    assert_eq!(status, StatusCode::OK, "{}", String::from_utf8_lossy(&body));
    serde_json::from_slice(&body).unwrap()
}

fn sample(name: &str, content: &str) -> Vec<u8> {
    from_folder(
        [
            (
                "SKILL.md".into(),
                format!("---\nname: {name}\ndescription: Test skill\n---\n{content}").into_bytes(),
            ),
            ("scripts/hello.ps1".into(), b"Write-Output hello".to_vec()),
        ]
        .into(),
    )
    .unwrap()
}

#[tokio::test]
async fn protected_routes_reject_missing_credentials_without_a_database() {
    let pool = PgPoolOptions::new()
        .connect_lazy("postgres://localhost:9/unreachable")
        .unwrap();
    let app = routes(AppState {
        config: Arc::new(config("http://127.0.0.1:9".into())),
        pool,
        http: reqwest::Client::new(),
        package_jobs: Arc::new(Semaphore::new(1)),
    });
    for path in ["/api/skills", "/api/skills/revisions", "/api/auth/me"] {
        assert_eq!(
            request(&app, Method::GET, path, None, "application/json", "")
                .await
                .status(),
            StatusCode::UNAUTHORIZED
        );
    }
    assert_eq!(
        request(
            &app,
            Method::POST,
            "/api/auth/login",
            None,
            "application/json",
            json!({"username":"test","password":"test"}).to_string()
        )
        .await
        .status(),
        StatusCode::SERVICE_UNAVAILABLE
    );
}

#[tokio::test]
#[ignore = "requires the isolated db_ranxin_skill_test database with the skill migration"]
async fn upload_review_publish_rollback_and_version_access() {
    let database = std::env::var("SKILL_TEST_DATABASE_URL").unwrap();
    let parsed = reqwest::Url::parse(&database).unwrap();
    assert_eq!(parsed.path(), "/db_ranxin_skill_test");
    assert!(matches!(parsed.host_str(), Some("127.0.0.1" | "localhost")));
    let pool = PgPoolOptions::new().connect(&database).await.unwrap();
    let (control, server) = fixture().await;
    let app = routes(AppState {
        config: Arc::new(config(control)),
        pool,
        http: reqwest::Client::new(),
        package_jobs: Arc::new(Semaphore::new(2)),
    });
    let viewer = token("viewer");
    let editor = token("admin");
    let publisher = token("super_admin");
    let name = format!("test-{}", Uuid::new_v4().simple());
    let zip = sample(&name, "Original");
    for url in [
        "/api/skills/drafts/1.0.0",
        "/api/skills/drafts/1.0.0?tags=unknown",
    ] {
        assert_eq!(
            request(
                &app,
                Method::POST,
                url,
                Some(&editor),
                "application/octet-stream",
                zip.clone()
            )
            .await
            .status(),
            StatusCode::BAD_REQUEST
        );
    }
    let draft_url = "/api/skills/drafts/1.0.0?tags=development,testing";
    assert_eq!(
        request(
            &app,
            Method::POST,
            draft_url,
            Some(&viewer),
            "application/octet-stream",
            zip.clone()
        )
        .await
        .status(),
        StatusCode::FORBIDDEN
    );
    let first = data(
        request(
            &app,
            Method::POST,
            draft_url,
            Some(&editor),
            "application/octet-stream",
            zip,
        )
        .await,
    )
    .await;
    let catalog = data(
        request(
            &app,
            Method::GET,
            &format!("/api/skills?q={name}"),
            Some(&viewer),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(catalog, json!([]));
    let base = format!("/api/skills/revisions/{}", first["id"].as_str().unwrap());
    let approval = json!({"sha256": first["sha256"]}).to_string();
    assert_eq!(
        request(
            &app,
            Method::POST,
            &format!("{base}/publish"),
            Some(&publisher),
            "application/json",
            approval.clone()
        )
        .await
        .status(),
        StatusCode::CONFLICT
    );
    let report = data(
        request(
            &app,
            Method::POST,
            &format!("{base}/review"),
            Some(&editor),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert!(report["review"].as_str().unwrap().contains("Test review"));
    assert_eq!(
        request(
            &app,
            Method::POST,
            &format!("{base}/publish"),
            Some(&editor),
            "application/json",
            approval.clone()
        )
        .await
        .status(),
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        request(
            &app,
            Method::POST,
            &format!("{base}/publish"),
            Some(&publisher),
            "application/json",
            approval
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );

    let boundary = "test-folder-boundary";
    let skill_markdown = format!("---\nname: {name}\ndescription: Test skill\n---\nUpdated");
    let multipart = format!("--{boundary}\r\nContent-Disposition: form-data; name=\"SKILL.md\"; filename=\"SKILL.md\"\r\n\r\n{skill_markdown}\r\n--{boundary}--\r\n");
    let second = data(
        request(
            &app,
            Method::POST,
            "/api/skills/drafts/2.0.0?tags=automation,testing",
            Some(&editor),
            &format!("multipart/form-data; boundary={boundary}"),
            multipart,
        )
        .await,
    )
    .await;
    let base = format!("/api/skills/revisions/{}", second["id"].as_str().unwrap());
    data(
        request(
            &app,
            Method::POST,
            &format!("{base}/review"),
            Some(&editor),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(
        request(
            &app,
            Method::POST,
            &format!("{base}/publish"),
            Some(&publisher),
            "application/json",
            json!({"sha256": second["sha256"]}).to_string()
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );
    let path = format!("/api/skills/{name}");
    let active = data(
        request(
            &app,
            Method::GET,
            &path,
            Some(&viewer),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(active["version"], "2.0.0");
    assert_eq!(active["tags"], json!(["testing", "automation"]));
    for (filter, expected) in [("testing,automation", 1), ("testing,development", 0)] {
        let results = data(
            request(
                &app,
                Method::GET,
                &format!("/api/skills?q={name}&tags={filter}"),
                Some(&viewer),
                "application/json",
                "",
            )
            .await,
        )
        .await;
        assert_eq!(results.as_array().unwrap().len(), expected);
    }
    assert_eq!(
        request(
            &app,
            Method::POST,
            &format!("{path}/versions/1.0.0/activate"),
            Some(&publisher),
            "application/json",
            ""
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );
    let active = data(
        request(
            &app,
            Method::GET,
            &path,
            Some(&viewer),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(active["version"], "1.0.0");
    assert_eq!(active["tags"], json!(["testing", "automation"]));
    let download = request(
        &app,
        Method::GET,
        &format!("{path}/versions/2.0.0/download"),
        Some(&viewer),
        "application/json",
        "",
    )
    .await;
    assert_eq!(download.status(), StatusCode::OK);
    assert_eq!(
        download.headers()[header::CONTENT_DISPOSITION],
        format!("attachment; filename=\"{name}-2.0.0.skill\"")
    );
    let bytes = to_bytes(download.into_body(), 1024 * 1024).await.unwrap();
    assert_eq!(sha256(&bytes), second["sha256"].as_str().unwrap());
    let direct_upload = Request::builder()
        .method("PUT")
        .uri("/api/skill-transfers/drafts/3.0.0/sample.skill?tags=development,testing")
        .header(header::AUTHORIZATION, "Bearer mcpd_test")
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .body(Body::from(sample(&name, "Direct upload")))
        .unwrap();
    let draft = data(app.clone().oneshot(direct_upload).await.unwrap()).await;
    assert_eq!(draft["version"], "3.0.0");
    assert_eq!(draft["author_id"], 1);
    let direct_export = Request::builder()
        .uri(format!("/api/skill-transfers/releases/{name}/2.0.0"))
        .header(header::AUTHORIZATION, "Bearer mcpd_test")
        .body(Body::empty())
        .unwrap();
    let response = app.oneshot(direct_export).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let exported = to_bytes(response.into_body(), 1024 * 1024).await.unwrap();
    assert_eq!(exported, bytes);
    server.abort();
}
