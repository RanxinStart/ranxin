use crate::{config::Config, state::AppState};
use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
    Router,
};
use serde_json::Value;
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use tower_cookies::CookieManagerLayer;
use uuid::Uuid;

#[tokio::test]
#[ignore = "requires isolated db_ranxin_control_file_test with control file migration"]
async fn file_center_is_idempotent_and_project_scoped() {
    let url = std::env::var("CONTROL_FILE_TEST_DATABASE_URL").unwrap();
    let parsed = url::Url::parse(&url).unwrap();
    assert_eq!(parsed.path(), "/db_ranxin_control_file_test");
    assert!(matches!(parsed.host_str(), Some("127.0.0.1" | "localhost")));
    let pool = PgPoolOptions::new().connect(&url).await.unwrap();
    let directory = std::env::temp_dir().join(format!("ranxin-file-test-{}", Uuid::new_v4()));
    let skill_token = Uuid::new_v4().simple().to_string();
    let other_token = Uuid::new_v4().simple().to_string();
    let config = Config {
        file_store_dir: directory.clone(),
        file_project_keys: [
            ("skill".into(), skill_token.clone()),
            ("other".into(), other_token.clone()),
        ]
        .into(),
        runtime_auth_file: None,
        database_url: String::new(),
        gateway_config_dir: String::new(),
        nginx_container_name: String::new(),
        docker_socket_path: String::new(),
        projects_host_root: String::new(),
        admin_user: String::new(),
        admin_password: String::new(),
        jwt_secret: Uuid::new_v4().to_string(),
        jwt_expiry_hours: 1,
        jwt_issuer: "test-control".into(),
        aes_key: None,
        oauth_issuer: "https://control.example.org".into(),
        public_url: "https://control.example.org".into(),
        oauth_resources: vec![],
    };
    let state = AppState::new(pool.clone(), config);
    let app = crate::router::app_routes(state.clone())
        .with_state(state)
        .layer(CookieManagerLayer::new());

    let object = format!("artifact-{}", Uuid::new_v4());
    let send = |method: &str, path: &str, token: &str, body: String| {
        dispatch(app.clone(), method, path, token, body)
    };
    // Construct requests before returning their futures so the dynamic path can be local to the caller.
    fn dispatch(
        app: Router,
        method: &str,
        path: &str,
        token: &str,
        body: String,
    ) -> impl std::future::Future<Output = axum::response::Response> + use<> {
        let mut builder = Request::builder().method(method).uri(path);
        if !token.is_empty() {
            builder = builder.header("authorization", format!("Bearer {token}"));
        }
        let request = builder.body(Body::from(body)).unwrap();
        async move { app.oneshot(request).await.unwrap() }
    }
    async fn json(response: axum::response::Response) -> Value {
        assert_eq!(response.status(), StatusCode::OK);
        serde_json::from_slice(&to_bytes(response.into_body(), 8192).await.unwrap()).unwrap()
    }

    let path = "/internal/files/skill";
    assert_eq!(
        send("POST", path, "", object.clone()).await.status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send("POST", path, &other_token, object.clone())
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send("GET", "/api/files", "", String::new()).await.status(),
        StatusCode::UNAUTHORIZED
    );
    let stored = json(send("POST", path, &skill_token, object.clone()).await).await;
    let retry = json(send("POST", path, &skill_token, object.clone()).await).await;
    assert_eq!(stored["id"], retry["id"]);
    let id = stored["id"].as_str().unwrap();
    assert_eq!(
        send(
            "GET",
            &format!("/internal/files/other/{id}"),
            &other_token,
            String::new()
        )
        .await
        .status(),
        StatusCode::NOT_FOUND
    );
    let download = send("GET", &format!("{path}/{id}"), &skill_token, String::new()).await;
    assert_eq!(download.status(), StatusCode::OK);
    assert_eq!(
        to_bytes(download.into_body(), 8192).await.unwrap().as_ref(),
        object.as_bytes()
    );
    let actions: Vec<String> =
        sqlx::query_scalar("SELECT action FROM audit_logs WHERE target_id = $1 ORDER BY action")
            .bind(id)
            .fetch_all(&pool)
            .await
            .unwrap();
    assert_eq!(actions, ["file.download", "file.upload"]);
    std::fs::remove_file(directory.join(stored["sha256"].as_str().unwrap())).unwrap();
    std::fs::remove_dir(directory).unwrap();
}
