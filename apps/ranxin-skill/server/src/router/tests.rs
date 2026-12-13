use super::*;
use crate::config::Config;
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
        signer: None,
    });
    for path in [
        "/mcp",
        "/mcp/",
        "/.well-known/oauth-protected-resource/mcp",
        "/api/skill-transfers/releases/example/1.0.0",
    ] {
        assert_eq!(
            request(&app, Method::GET, path, None, "application/json", "")
                .await
                .status(),
            StatusCode::NOT_FOUND,
            "{path}"
        );
    }
    for path in [
        "/api/skills",
        "/api/skills/revisions",
        "/api/skills/example/versions/1.0.0/document",
        "/api/auth/me",
    ] {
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
async fn openapi_describes_capabilities_and_signature() {
    let pool = PgPoolOptions::new()
        .connect_lazy("postgres://localhost:9/unreachable")
        .unwrap();
    let app = routes(AppState {
        config: Arc::new(config("http://127.0.0.1:9".into())),
        pool,
        http: reqwest::Client::new(),
        package_jobs: Arc::new(Semaphore::new(1)),
        signer: None,
    });
    let response = request(
        &app,
        Method::GET,
        "/api/agent/openapi.json",
        None,
        "application/json",
        "",
    )
    .await;
    assert_eq!(
        response.headers().get(header::CACHE_CONTROL).unwrap(),
        "no-store"
    );
    let spec = data(response).await;
    assert_eq!(spec["openapi"], "3.1.0");
    assert_eq!(spec["servers"][0]["url"], "https://skill.ranxin.cc");
    let schemes = spec["components"]["securitySchemes"].as_object().unwrap();
    assert!(schemes.contains_key("RxPrincipal"));
    assert!(schemes.contains_key("RxCanonical"));
    assert!(schemes.contains_key("RxSignature"));
    let upload = &spec["paths"]["/api/agent/upload_skill"]["post"];
    assert_eq!(upload["operationId"], "upload_skill");
    assert!(upload["requestBody"]["content"]
        .get("application/octet-stream")
        .is_some());
    let params = upload["parameters"].as_array().unwrap();
    assert_eq!(params.len(), 5);
    assert!(params.iter().any(|param| param["name"] == "folder_description"));
    let version = params
        .iter()
        .find(|param| param["name"] == "version")
        .unwrap();
    assert_eq!(version["required"], true);
    let tags = params.iter().find(|param| param["name"] == "tags").unwrap();
    assert_eq!(tags["required"], true);
    assert!(tags["description"].as_str().unwrap().contains("development"));
    let binary = &upload["requestBody"]["content"]["application/octet-stream"]["schema"];
    assert_eq!(binary["type"], "string");
    assert_eq!(binary["format"], "binary");
    let resolve = &spec["paths"]["/api/agent/resolve_skill"]["post"]["responses"];
    assert!(resolve["200"]["content"]["application/json"]["schema"].is_object());
    let move_skill = &spec["paths"]["/api/agent/move_skill"]["post"];
    assert_eq!(move_skill["operationId"], "move_skill");
    assert!(move_skill["responses"]["403"].is_object());
    assert!(move_skill["responses"]["409"].is_object());
    let create_folder = &spec["paths"]["/api/agent/create_folder"]["post"];
    assert_eq!(create_folder["operationId"], "create_folder");
    assert!(create_folder["responses"]["403"].is_object());
    assert!(create_folder["responses"]["400"].is_object());
    for schema in ["CreateFolder", "UpdateFolderDescription"] {
        assert!(spec["components"]["schemas"][schema]["required"]
            .as_array().unwrap().iter().any(|field| field == "description"));
    }
    for operation in [
        "list_skill_versions",
        "list_drafts",
        "publish_draft",
        "activate_skill_version",
        "rename_folder",
        "update_folder_description",
        "update_skill_tags",
        "delete_empty_folder",
        "archive_skill",
        "list_archived_skills",
        "restore_skill",
        "delete_draft",
        "export_folder_bundle",
        "import_folder_bundle",
    ] {
        let path = format!("/api/agent/{operation}");
        let method = &spec["paths"][path.as_str()]["post"];
        assert_eq!(method["operationId"], operation);
        assert!(method["responses"]["401"].is_object());
    }
    let import = &spec["paths"]["/api/agent/import_folder_bundle"]["post"];
    assert!(import["requestBody"]["content"]["application/zip"]["schema"].is_object());
    let export = &spec["paths"]["/api/agent/export_folder_bundle"]["post"];
    assert!(export["responses"]["200"]["content"]["application/zip"]["schema"].is_object());
    let check = &spec["paths"]["/api/agent/check_skill"]["post"];
    assert_eq!(check["operationId"], "check_skill");
    assert!(check["requestBody"]["content"]["application/octet-stream"]["schema"].is_object());
    assert!(check["description"].as_str().unwrap().contains(
        ranxin_skill::package::UPLOAD_RULES_VERSION
    ));
    assert_eq!(spec["paths"].as_object().unwrap().len(), 23);
}

#[tokio::test]
async fn agent_listing_is_public_and_calls_require_signature() {
    let pool = PgPoolOptions::new()
        .connect_lazy("postgres://localhost:9/unreachable")
        .unwrap();
    let app = routes(AppState {
        config: Arc::new(config("http://127.0.0.1:9".into())),
        pool: pool.clone(),
        http: reqwest::Client::new(),
        package_jobs: Arc::new(Semaphore::new(1)),
        signer: None,
    });
    assert_eq!(
        request(
            &app,
            Method::GET,
            "/api/agent/openapi.json",
            None,
            "application/json",
            ""
        )
        .await
        .status(),
        StatusCode::OK
    );
    assert_eq!(
        request(
            &app,
            Method::POST,
            "/api/agent/unknown",
            None,
            "application/json",
            "{}"
        )
        .await
        .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        request(
            &app,
            Method::POST,
            "/api/agent/list_folders",
            None,
            "application/json",
            "{}"
        )
        .await
        .status(),
        StatusCode::SERVICE_UNAVAILABLE
    );
    let signed = routes(AppState {
        config: Arc::new(config("http://127.0.0.1:9".into())),
        pool,
        http: reqwest::Client::new(),
        package_jobs: Arc::new(Semaphore::new(1)),
        signer: crate::modules::agent::Verifier::new(
            "tester ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGx0ZXN0a2V5Zm9ydGVzdGluZ29ubHk=",
            "ranxin-skill-test-http",
        )
        .map(Arc::new),
    });
    for operation in [
        "check_skill",
        "list_skill_versions",
        "list_drafts",
        "publish_draft",
        "activate_skill_version",
        "rename_folder",
        "update_folder_description",
        "update_skill_tags",
        "delete_empty_folder",
        "archive_skill",
        "list_archived_skills",
        "restore_skill",
        "delete_draft",
        "export_folder_bundle",
        "import_folder_bundle",
    ] {
        let uri = format!("/api/agent/{operation}");
        assert_eq!(
            request(&signed, Method::POST, &uri, None, "application/json", "{}")
                .await
                .status(),
            StatusCode::UNAUTHORIZED,
            "{operation}"
        );
    }
    assert_eq!(
        request(
            &signed,
            Method::POST,
            "/api/agent/create_folder",
            None,
            "application/json",
            r#"{"name":"example"}"#,
        )
        .await
        .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        request(
            &signed,
            Method::POST,
            "/api/agent/move_skill",
            None,
            "application/json",
            json!({"name":"example","folder_id":Uuid::nil()}).to_string(),
        )
        .await
        .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        request(
            &signed,
            Method::POST,
            "/api/agent/list_folders",
            None,
            "application/json",
            "{}"
        )
        .await
        .status(),
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
#[ignore = "requires the isolated db_ranxin_skill_test database with the skill migration"]
async fn upload_publish_rollback_and_version_access() {
    let database = std::env::var("SKILL_TEST_DATABASE_URL").unwrap();
    let parsed = reqwest::Url::parse(&database).unwrap();
    assert_eq!(parsed.path(), "/db_ranxin_skill_test");
    assert!(matches!(parsed.host_str(), Some("127.0.0.1" | "localhost")));
    let pool = PgPoolOptions::new().connect(&database).await.unwrap();
    let (control, server) = fixture().await;
    let app = routes(AppState {
        config: Arc::new(config(control)),
        pool: pool.clone(),
        http: reqwest::Client::new(),
        package_jobs: Arc::new(Semaphore::new(2)),
        signer: None,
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
    let draft_url = "/api/skills/drafts/1.0.0?tags=development,testing&folder_id=00000000-0000-0000-0000-000000000001";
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
    let removed = request(
        &app,
        Method::POST,
        &format!("{base}/review"),
        Some(&editor),
        "application/json",
        "",
    )
    .await;
    assert_eq!(removed.status(), StatusCode::NOT_FOUND);
    assert_eq!(
        request(
            &app,
            Method::POST,
            &format!("{base}/publish"),
            Some(&publisher),
            "application/json",
            json!({"sha256":"wrong"}).to_string()
        )
        .await
        .status(),
        StatusCode::CONFLICT
    );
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
            "/api/skills/drafts/2.0.0?tags=automation,testing&folder_id=00000000-0000-0000-0000-000000000001",
            Some(&editor),
            &format!("multipart/form-data; boundary={boundary}"),
            multipart,
        )
        .await,
    )
    .await;
    let base = format!("/api/skills/revisions/{}", second["id"].as_str().unwrap());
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
    let document = data(
        request(
            &app, Method::GET, &format!("{path}/versions/2.0.0/document"),
            Some(&viewer), "application/json", "",
        ).await,
    ).await;
    assert_eq!(document["version"], "2.0.0");
    assert_ne!(document["version"], active["version"]);
    assert_eq!(document["document"], skill_markdown);
    assert_eq!(document["resources"], json!([]));
    assert_eq!(
        request(
            &app, Method::GET, &format!("{path}/versions/99.0.0/document"),
            Some(&viewer), "application/json", "",
        ).await.status(),
        StatusCode::NOT_FOUND,
    );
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
    let shared_id = ranxin_skill::folders::SHARED_ID;
    assert_eq!(active["folder_id"], shared_id.to_string());
    let missing_destination = request(
        &app,
        Method::POST,
        "/api/skills/drafts/1.0.0?tags=development",
        Some(&editor),
        "application/octet-stream",
        sample("folder-test", "Missing destination"),
    )
    .await;
    assert_eq!(missing_destination.status(), StatusCode::BAD_REQUEST);
    let project_name = format!("project-{}", Uuid::new_v4().simple());
    let project_skill = format!("skill-{}", Uuid::new_v4().simple());
    let created = request(
        &app,
        Method::POST,
        &format!("/api/skills/drafts/1.0.0?tags=development&create_folder={project_name}&folder_description=Project%20skills"),
        Some(&editor),
        "application/octet-stream",
        sample(&project_skill, "Project upload"),
    )
    .await;
    let created = data(created).await;
    let draft_id = created["id"].as_str().unwrap();
    let publish_path = format!("/api/skills/revisions/{draft_id}/publish");
    assert_eq!(
        request(
            &app,
            Method::POST,
            &publish_path,
            Some(&publisher),
            "application/json",
            json!({"sha256":created["sha256"]}).to_string()
        )
        .await
        .status(),
        StatusCode::NO_CONTENT
    );
    let folders = data(
        request(
            &app,
            Method::GET,
            "/api/skills/catalog/folders",
            Some(&viewer),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    let folder = folders
        .as_array()
        .unwrap()
        .iter()
        .find(|folder| folder["name"] == project_name)
        .unwrap();
    assert_eq!(folder["description"], "Project skills");
    let folder_id = folder["id"].as_str().unwrap();
    let description_path = format!("/api/skills/catalog/folders/{folder_id}/description");
    for (token, description, status) in [
        (&viewer, "New scope", StatusCode::FORBIDDEN),
        (&editor, "  ", StatusCode::BAD_REQUEST),
        (&editor, "New scope", StatusCode::OK),
    ] {
        let response = request(
            &app, Method::PUT, &description_path, Some(token), "application/json",
            json!({"description": description}).to_string(),
        ).await;
        assert_eq!(response.status(), status);
        if status == StatusCode::OK {
            assert_eq!(data(response).await["description"], "New scope");
        }
    }
    let tags_path = format!("/api/skills/{project_skill}/tags");
    for (token, tags, status) in [
        (&viewer, json!(["data"]), StatusCode::FORBIDDEN),
        (&editor, json!(["unknown"]), StatusCode::BAD_REQUEST),
        (&editor, json!(["data"]), StatusCode::OK),
    ] {
        let response = request(
            &app, Method::PUT, &tags_path, Some(token), "application/json", tags.to_string(),
        ).await;
        assert_eq!(response.status(), status);
        if status == StatusCode::OK {
            assert_eq!(data(response).await, tags);
        }
    }
    let revised_catalog = data(request(
        &app, Method::GET,
        &format!("/api/skills?q={project_skill}&folder_id={folder_id}&tags=data"),
        Some(&viewer), "application/json", "",
    ).await).await;
    assert_eq!(revised_catalog[0]["tags"], json!(["data"]));
    let wrong_folder = request(
        &app,
        Method::POST,
        &format!("/api/skills/drafts/3.0.0?tags=testing&folder_id={folder_id}"),
        Some(&editor),
        "application/octet-stream",
        sample(&name, "Conflicting folder"),
    )
    .await;
    assert_eq!(wrong_folder.status(), StatusCode::CONFLICT);
    let filtered = data(
        request(
            &app,
            Method::GET,
            &format!("/api/skills?q={name}&folder_id={folder_id}"),
            Some(&viewer),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(filtered, json!([]));
    let export_path = format!("/api/skills/catalog/folders/{folder_id}/bundle");
    let exported_bundle = request(
        &app,
        Method::GET,
        &export_path,
        Some(&viewer),
        "application/json",
        "",
    )
    .await;
    assert_eq!(exported_bundle.status(), StatusCode::OK);
    let archive = to_bytes(exported_bundle.into_body(), 16 * 1024 * 1024)
        .await
        .unwrap();
    let results = data(
        request(
            &app,
            Method::POST,
            &export_path,
            Some(&editor),
            "application/octet-stream",
            archive,
        )
        .await,
    )
    .await;
    assert!(results
        .as_array()
        .unwrap()
        .iter()
        .any(|item| item["name"] == project_skill && item["error"] == "该版本已经发布"));
    let imported_name = format!("imported-{}", Uuid::new_v4().simple());
    let package = sample(&imported_name, "Imported draft");
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    zip.start_file("manifest.json", zip::write::SimpleFileOptions::default())
        .unwrap();
    serde_json::to_writer(&mut zip, &json!({"format":1,"skills":[{"name":imported_name,"version":"1.0.0","tags":["testing"],"sha256":sha256(&package)}]})).unwrap();
    zip.start_file(
        format!("{imported_name}-1.0.0.skill"),
        zip::write::SimpleFileOptions::default(),
    )
    .unwrap();
    std::io::Write::write_all(&mut zip, &package).unwrap();
    let archive = zip.finish().unwrap().into_inner();
    let results = data(
        request(
            &app,
            Method::POST,
            &format!("/api/skills/catalog/folders/{folder_id}/bundle"),
            Some(&editor),
            "application/octet-stream",
            archive,
        )
        .await,
    )
    .await;
    assert!(results[0]["draft_id"].is_string());
    let direct_upload = Request::builder()
        .method("PUT")
        .uri("/api/skill-transfers/drafts/3.0.0/sample.skill?tags=development,testing&folder_id=00000000-0000-0000-0000-000000000001")
        .header(header::AUTHORIZATION, "Bearer mcpd_test")
        .header(header::CONTENT_TYPE, "application/octet-stream")
        .body(Body::from(sample(&name, "Direct upload")))
        .unwrap();
    assert_eq!(
        app.clone().oneshot(direct_upload).await.unwrap().status(),
        StatusCode::NOT_FOUND
    );
    let initial = request(
        &app,
        Method::POST,
        "/api/skills/drafts/3.0.0?tags=development,testing&folder_id=00000000-0000-0000-0000-000000000001",
        Some(&editor),
        "application/octet-stream",
        sample(&name, "Direct upload"),
    ).await;
    assert_eq!(data(initial).await["published"], false);
    let direct_export = Request::builder()
        .uri(format!("/api/skill-transfers/releases/{name}/2.0.0"))
        .header(header::AUTHORIZATION, "Bearer mcpd_test")
        .body(Body::empty())
        .unwrap();
    assert_eq!(
        app.clone().oneshot(direct_export).await.unwrap().status(),
        StatusCode::NOT_FOUND
    );
    drop(bytes);
    let draft_upload =
        "/api/skills/drafts/8.0.0?tags=development&folder_id=00000000-0000-0000-0000-000000000001";
    let draft_name = format!("delete-{}", Uuid::new_v4().simple());
    let mut draft_paths = Vec::new();
    for description in ["First draft", "Replacement draft"] {
        let response = request(
            &app,
            Method::POST,
            draft_upload,
            Some(&editor),
            "application/octet-stream",
            sample(&draft_name, description),
        )
        .await;
        let draft = data(response).await;
        draft_paths.push(format!(
            "/api/skills/revisions/{}",
            draft["id"].as_str().unwrap()
        ));
    }
    for (path, user, expected) in [
        (&draft_paths[1], &viewer, StatusCode::FORBIDDEN),
        (&draft_paths[0], &editor, StatusCode::CONFLICT),
        (&draft_paths[1], &editor, StatusCode::NO_CONTENT),
        (&draft_paths[0], &editor, StatusCode::NOT_FOUND),
        (&draft_paths[1], &editor, StatusCode::NOT_FOUND),
    ] {
        assert_eq!(
            request(&app, Method::DELETE, path, Some(user), "", Vec::<u8>::new())
                .await
                .status(),
            expected,
        );
    }
    let deleted: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM skill_audit WHERE action = 'skill.draft.delete' AND subject LIKE $1",
    )
    .bind(format!("{draft_name}/8.0.0 %"))
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(deleted, 1);

    let settings = "/api/skills/settings/auto-publish";
    let current = data(
        request(
            &app,
            Method::GET,
            settings,
            Some(&publisher),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(current["auto_publish"], false);
    let enable = json!({"auto_publish":true}).to_string();
    assert_eq!(
        request(
            &app,
            Method::PUT,
            settings,
            Some(&editor),
            "application/json",
            enable.clone()
        )
        .await
        .status(),
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        request(
            &app,
            Method::PUT,
            settings,
            None,
            "application/json",
            enable.clone()
        )
        .await
        .status(),
        StatusCode::UNAUTHORIZED
    );
    let enabled = data(
        request(
            &app,
            Method::PUT,
            settings,
            Some(&publisher),
            "application/json",
            enable,
        )
        .await,
    )
    .await;
    assert_eq!(enabled["auto_publish"], true);
    let migration =
        include_str!("../../../../../infra/ranxin-data/migrations/skill/V__1.3.0__auto_publish.sql");
    sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    let retained = data(
        request(
            &app,
            Method::GET,
            settings,
            Some(&publisher),
            "application/json",
            "",
        )
        .await,
    )
    .await;
    assert_eq!(retained["auto_publish"], true);
    let before_retry = request(&app, Method::POST,
        "/api/skills/drafts/3.0.0?tags=development,testing&folder_id=00000000-0000-0000-0000-000000000001",
        Some(&editor), "application/octet-stream", sample(&name, "Direct upload")).await;
    assert_eq!(data(before_retry).await["published"], false);
    let upload_path =
        "/api/skills/drafts/4.0.0?tags=development&folder_id=00000000-0000-0000-0000-000000000001";
    let latest = data(
        request(
            &app,
            Method::POST,
            upload_path,
            Some(&editor),
            "application/octet-stream",
            sample(&name, "Automatic release"),
        )
        .await,
    )
    .await;
    assert_eq!(latest["published"], true);
    let retry = data(
        request(
            &app,
            Method::POST,
            upload_path,
            Some(&editor),
            "application/octet-stream",
            sample(&name, "Automatic release"),
        )
        .await,
    )
    .await;
    assert_eq!(retry["id"], latest["id"]);
    assert_eq!(retry["published"], true);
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
    assert_eq!(active["version"], "4.0.0");
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM skill_audit WHERE action='skill.auto_publish' AND subject LIKE $1",
    )
    .bind(format!("{name}/4.0.0 %"))
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(count, 1);
    let disable = json!({"auto_publish":false}).to_string();
    data(
        request(
            &app,
            Method::PUT,
            settings,
            Some(&publisher),
            "application/json",
            disable,
        )
        .await,
    )
    .await;
    let disabled = data(request(&app, Method::POST,
        "/api/skills/drafts/5.0.0?tags=development&folder_id=00000000-0000-0000-0000-000000000001",
        Some(&editor), "application/octet-stream", sample(&name, "After disabling")).await).await;
    assert_eq!(disabled["published"], false);
    let archive = format!("/api/skills/{name}/archive");
    let explicit = format!("{path}?version=4.0.0");
    let catalog = format!("/api/skills?q={name}");
    let archive_list =
        "/api/skills/catalog/archived?folder_id=00000000-0000-0000-0000-000000000001";
    for (method, uri, user, expected) in [
        (
            Method::PUT,
            archive.as_str(),
            &editor,
            StatusCode::FORBIDDEN,
        ),
        (
            Method::PUT,
            archive.as_str(),
            &publisher,
            StatusCode::NO_CONTENT,
        ),
        (
            Method::PUT,
            archive.as_str(),
            &publisher,
            StatusCode::NO_CONTENT,
        ),
        (Method::GET, path.as_str(), &viewer, StatusCode::NOT_FOUND),
        (
            Method::GET,
            explicit.as_str(),
            &viewer,
            StatusCode::NOT_FOUND,
        ),
        (Method::GET, archive_list, &viewer, StatusCode::FORBIDDEN),
    ] {
        assert_eq!(
            request(&app, method, uri, Some(user), "", "")
                .await
                .status(),
            expected
        );
    }
    assert_eq!(
        data(request(&app, Method::GET, &catalog, Some(&viewer), "", "").await).await,
        json!([])
    );
    let archives =
        data(request(&app, Method::GET, archive_list, Some(&publisher), "", "").await).await;
    assert!(archives
        .as_array()
        .unwrap()
        .iter()
        .any(|item| item["name"] == name && item["active_version"] == "4.0.0"));
    assert_eq!(
        request(&app, Method::DELETE, &archive, Some(&publisher), "", "")
            .await
            .status(),
        StatusCode::NO_CONTENT
    );
    let restored = data(request(&app, Method::GET, &path, Some(&viewer), "", "").await).await;
    assert_eq!(restored["version"], "4.0.0");
    let events: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM skill_audit WHERE subject = $1 AND action IN ('skill.archive', 'skill.restore') ORDER BY action",
    )
    .bind(&name)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(events, ["skill.archive", "skill.restore"]);
    server.abort();
}
