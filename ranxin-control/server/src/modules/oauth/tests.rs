use super::{model::AuthorizeRequest, service};
use crate::{
    config::Config,
    modules::auth::{model::User, service as auth},
    state::AppState,
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
    response::Response,
    Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::{postgres::PgPoolOptions, PgPool};
use tower::ServiceExt;
use tower_cookies::CookieManagerLayer;

fn config() -> Config {
    Config {
        file_store_dir: std::env::temp_dir(),
        file_project_keys: Default::default(),
        runtime_auth_file: None,
        database_url: String::new(),
        gateway_config_dir: String::new(),
        nginx_container_name: String::new(),
        docker_socket_path: String::new(),
        projects_host_root: String::new(),
        admin_user: String::new(),
        admin_password: String::new(),
        jwt_secret: service::secret(),
        jwt_expiry_hours: 1,
        jwt_issuer: "test-control".into(),
        aes_key: None,
        oauth_issuer: "https://control.example.org".into(),
        public_url: "https://control.example.test".into(),
        oauth_resources: serde_json::from_str(include_str!("resources.json")).unwrap(),
    }
}
fn app(state: AppState) -> Router {
    crate::router::app_routes(state.clone())
        .merge(super::public_routes())
        .nest(
            "/api/oauth/grants",
            super::management_routes().layer(axum::middleware::from_fn_with_state(
                state.clone(),
                crate::modules::auth::middleware::auth_middleware,
            )),
        )
        .with_state(state)
        .layer(CookieManagerLayer::new())
}
async fn send(
    app: &Router,
    method: &str,
    uri: &str,
    cookie: Option<&str>,
    content_type: &str,
    body: String,
) -> Response {
    let mut r = Request::builder()
        .method(method)
        .uri(uri)
        .header("content-type", content_type);
    if let Some(c) = cookie {
        r = r.header("cookie", c);
    }
    app.clone()
        .oneshot(r.body(Body::from(body)).unwrap())
        .await
        .unwrap()
}
async fn value(response: Response) -> Value {
    serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap()
}
fn form(pairs: &[(&str, &str)]) -> String {
    url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(pairs.iter().copied())
        .finish()
}

#[tokio::test]
async fn discovery_is_public_and_sensitive_endpoints_require_credentials() {
    let pool = PgPoolOptions::new()
        .connect_lazy("postgres://test@127.0.0.1:9/unreachable")
        .unwrap();
    let app = app(AppState::new(pool, config()));
    let response = send(
        &app,
        "GET",
        "/.well-known/oauth-authorization-server",
        None,
        "application/json",
        String::new(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let meta = value(response).await;
    assert_eq!(meta["code_challenge_methods_supported"][0], "S256");
    for uri in [
        "/oauth/consent?request_id=00000000-0000-0000-0000-000000000000",
        "/api/oauth/grants",
    ] {
        assert_eq!(
            send(&app, "GET", uri, None, "application/json", String::new())
                .await
                .status(),
            StatusCode::UNAUTHORIZED
        );
    }
    assert_eq!(
        send(
            &app,
            "POST",
            "/oauth/introspect",
            None,
            "application/x-www-form-urlencoded",
            form(&[("token", "invalid"), ("resource", "https://ranxin.cc/mcp/")])
        )
        .await
        .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send(
            &app,
            "POST",
            "/oauth/register",
            None,
            "application/json",
            json!({"redirect_uris":["http://evil.example.org/callback"]}).to_string()
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
}

async fn create_user(pool: &PgPool, config: &Config, role: &str) -> (i32, String) {
    let username = format!("test-{}", uuid::Uuid::new_v4().simple());
    let user=sqlx::query_as::<_,User>("INSERT INTO users(username,password_hash,role) VALUES($1,'not-a-login-password',$2) RETURNING *")
        .bind(username).bind(role).fetch_one(pool).await.unwrap();
    let (token, _) = auth::create_token(config, &user).unwrap();
    (user.id, format!("auth_token={token}"))
}

async fn issue_code(
    app: &Router,
    cookie: &str,
    client: &str,
    scope: &str,
    approve: bool,
) -> String {
    let request = AuthorizeRequest {
        client_id: client.into(),
        redirect_uri: "https://client.example.org/callback".into(),
        response_type: "code".into(),
        resource: "https://ranxin.cc/mcp/".into(),
        scope: scope.into(),
        code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM".into(),
        code_challenge_method: "S256".into(),
        state: "test-state".into(),
    };
    let query = serde_json::to_value(&request).unwrap();
    let pairs: Vec<(&str, &str)> = query
        .as_object()
        .unwrap()
        .iter()
        .map(|(k, v)| (k.as_str(), v.as_str().unwrap()))
        .collect();
    let auth_uri = format!("/oauth/authorize?{}", form(&pairs));
    assert_eq!(
        send(
            app,
            "GET",
            &auth_uri,
            None,
            "application/json",
            String::new()
        )
        .await
        .status(),
        StatusCode::SEE_OTHER
    );
    let response = send(
        app,
        "GET",
        &auth_uri,
        Some(cookie),
        "application/json",
        String::new(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::SEE_OTHER);
    let redirect = response.headers()["location"].to_str().unwrap();
    let url = url::Url::parse(&format!("https://control.example.org{redirect}")).unwrap();
    let request_id = url
        .query_pairs()
        .find(|p| p.0 == "request_id")
        .unwrap()
        .1
        .to_string();
    let consent = value(
        send(
            app,
            "GET",
            &format!("/oauth/consent?request_id={request_id}"),
            Some(cookie),
            "application/json",
            String::new(),
        )
        .await,
    )
    .await;
    let bad = send(
        app,
        "POST",
        "/oauth/consent",
        Some(cookie),
        "application/json",
        json!({"request_id":request_id,"csrf_token":"wrong","approve":true}).to_string(),
    )
    .await;
    assert_eq!(bad.status(), StatusCode::FORBIDDEN);
    let response = send(
        app,
        "POST",
        "/oauth/consent",
        Some(cookie),
        "application/json",
        json!({"request_id":request_id,"csrf_token":consent["csrf_token"],"approve":approve})
            .to_string(),
    )
    .await;
    assert_eq!(response.status(), StatusCode::OK);
    let response = value(response).await;
    let redirect = url::Url::parse(response["redirect_url"].as_str().unwrap()).unwrap();
    assert!(redirect
        .query_pairs()
        .any(|(k, v)| k == "state" && v == "test-state"));
    assert!(redirect
        .query_pairs()
        .any(|(k, v)| k == "iss" && v == "https://control.example.org"));
    if !approve {
        assert!(redirect
            .query_pairs()
            .any(|(k, v)| k == "error" && v == "access_denied"));
        return String::new();
    }
    redirect
        .query_pairs()
        .find(|p| p.0 == "code")
        .unwrap()
        .1
        .to_string()
}

async fn introspect(app: &Router, token: &str, key: &str, resource: &str) -> Value {
    let body = form(&[("token", token), ("resource", resource)]);
    let r = Request::builder()
        .method("POST")
        .uri("/oauth/introspect")
        .header("content-type", "application/x-www-form-urlencoded")
        .header("x-api-key", key)
        .body(Body::from(body))
        .unwrap();
    let response = app.clone().oneshot(r).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    value(response).await
}

#[tokio::test]
#[ignore = "requires an explicitly configured disposable local PostgreSQL with control migrations"]
async fn oauth_postgres_end_to_end() {
    let uri = std::env::var("OAUTH_TEST_DATABASE_URL").expect("Set a disposable test database URL");
    let parsed = url::Url::parse(&uri).unwrap();
    assert!(
        matches!(parsed.host_str(), Some("127.0.0.1" | "localhost"))
            && parsed.path() == "/ranxin_oauth_test",
        "Only the isolated local test database is allowed"
    );
    let pool = PgPoolOptions::new()
        .max_connections(6)
        .connect(&uri)
        .await
        .unwrap();
    let conf = config();
    let (user_id, cookie) = create_user(&pool, &conf, "admin").await;
    let (_, other_cookie) = create_user(&pool, &conf, "viewer").await;
    let key = crate::modules::api_key::service::create_api_key(
        &pool,
        "oauth-integration-test",
        None, // Isolated service credential, independent of the OAuth subject being disabled.
        None,
    )
    .await
    .unwrap()
    .api_key;
    let app = app(AppState::new(pool.clone(), conf));
    let registered=send(&app,"POST","/oauth/register",None,"application/json",json!({"client_name":"Integration test client","redirect_uris":["https://client.example.org/callback"]}).to_string()).await;
    assert_eq!(registered.status(), StatusCode::CREATED);
    let registered = value(registered).await;
    let client = registered["client_id"].as_str().unwrap();
    issue_code(&app, &cookie, client, "blog:read", false).await;
    let code = issue_code(&app, &cookie, client, "blog:read blog:write", true).await;
    let base = [
        ("grant_type", "authorization_code"),
        ("client_id", client),
        ("redirect_uri", "https://client.example.org/callback"),
        ("code", &code),
        ("resource", "https://ranxin.cc/mcp/"),
    ];
    let mut bad = base.to_vec();
    bad.push(("code_verifier", "wrong"));
    assert_eq!(
        send(
            &app,
            "POST",
            "/oauth/token",
            None,
            "application/x-www-form-urlencoded",
            form(&bad)
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    let mut good = base.to_vec();
    good.push((
        "code_verifier",
        "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
    ));
    let body = form(&good);
    let (r1, r2) = tokio::join!(
        send(
            &app,
            "POST",
            "/oauth/token",
            None,
            "application/x-www-form-urlencoded",
            body.clone()
        ),
        send(
            &app,
            "POST",
            "/oauth/token",
            None,
            "application/x-www-form-urlencoded",
            body
        )
    );
    let (success, fail) = if r1.status() == StatusCode::OK {
        (r1, r2)
    } else {
        (r2, r1)
    };
    assert_eq!(success.status(), StatusCode::OK);
    assert_eq!(fail.status(), StatusCode::BAD_REQUEST);
    assert_eq!(success.headers()["cache-control"], "no-store");
    let tokens = value(success).await;
    let access = tokens["access_token"].as_str().unwrap();
    let refresh = tokens["refresh_token"].as_str().unwrap();
    // Current account state and role must apply to previously issued OAuth tokens.
    sqlx::query("UPDATE users SET is_active=false WHERE id=$1")
        .bind(user_id)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        introspect(&app, access, &key, "https://ranxin.cc/mcp/").await["active"],
        false
    );
    sqlx::query("UPDATE users SET is_active=true,role='viewer' WHERE id=$1")
        .bind(user_id)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        introspect(&app, access, &key, "https://ranxin.cc/mcp/").await["active"],
        false
    );
    sqlx::query("UPDATE users SET role='admin' WHERE id=$1")
        .bind(user_id)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        introspect(&app, access, &key, "https://ranxin.cc/mcp/").await["active"],
        true
    );
    assert_eq!(
        introspect(&app, access, &key, "https://memory.ranxin.cc/mcp/").await["active"],
        false
    );
    let grants = value(
        send(
            &app,
            "GET",
            "/api/oauth/grants",
            Some(&cookie),
            "application/json",
            String::new(),
        )
        .await,
    )
    .await;
    let id = grants["data"][0]["id"].as_str().unwrap();
    assert_eq!(
        send(
            &app,
            "POST",
            &format!("/api/oauth/grants/{id}/revoke"),
            Some(&other_cookie),
            "application/json",
            "{}".into()
        )
        .await
        .status(),
        StatusCode::NOT_FOUND
    );
    // Refresh narrows scope, rotates once, and detects reuse across the whole grant family.
    let refresh_body = form(&[
        ("grant_type", "refresh_token"),
        ("client_id", client),
        ("resource", "https://ranxin.cc/mcp/"),
        ("refresh_token", refresh),
        ("scope", "blog:read"),
    ]);
    let rotated = send(
        &app,
        "POST",
        "/oauth/token",
        None,
        "application/x-www-form-urlencoded",
        refresh_body.clone(),
    )
    .await;
    assert_eq!(rotated.status(), StatusCode::OK);
    let rotated = value(rotated).await;
    let new_access = rotated["access_token"].as_str().unwrap();
    sqlx::query("UPDATE oauth_tokens SET expires_at=NOW()-INTERVAL '1 second' WHERE token_hash=$1")
        .bind(service::hash(new_access))
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        introspect(&app, new_access, &key, "https://ranxin.cc/mcp/").await["active"],
        false
    );
    sqlx::query("UPDATE oauth_tokens SET expires_at=NOW()+INTERVAL '1 hour' WHERE token_hash=$1")
        .bind(service::hash(new_access))
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        introspect(&app, new_access, &key, "https://ranxin.cc/mcp/").await["scope"],
        "blog:read"
    );
    let expand = form(&[
        ("grant_type", "refresh_token"),
        ("client_id", client),
        ("resource", "https://ranxin.cc/mcp/"),
        ("refresh_token", rotated["refresh_token"].as_str().unwrap()),
        ("scope", "blog:write"),
    ]);
    assert_eq!(
        send(
            &app,
            "POST",
            "/oauth/token",
            None,
            "application/x-www-form-urlencoded",
            expand
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        send(
            &app,
            "POST",
            "/oauth/token",
            None,
            "application/x-www-form-urlencoded",
            refresh_body
        )
        .await
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        introspect(&app, new_access, &key, "https://ranxin.cc/mcp/").await["active"],
        false
    );
    // A fresh grant can be revoked by its owner and is immediately inactive.
    let code = issue_code(&app, &cookie, client, "blog:read", true).await;
    let body = form(&[
        ("grant_type", "authorization_code"),
        ("client_id", client),
        ("redirect_uri", "https://client.example.org/callback"),
        ("code", &code),
        ("resource", "https://ranxin.cc/mcp/"),
        (
            "code_verifier",
            "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
        ),
    ]);
    let tokens = value(
        send(
            &app,
            "POST",
            "/oauth/token",
            None,
            "application/x-www-form-urlencoded",
            body,
        )
        .await,
    )
    .await;
    let grants = value(
        send(
            &app,
            "GET",
            "/api/oauth/grants",
            Some(&cookie),
            "application/json",
            String::new(),
        )
        .await,
    )
    .await;
    let id = grants["data"][0]["id"].as_str().unwrap();
    assert_eq!(
        send(
            &app,
            "POST",
            &format!("/api/oauth/grants/{id}/revoke"),
            Some(&cookie),
            "application/json",
            "{}".into()
        )
        .await
        .status(),
        StatusCode::OK
    );
    assert_eq!(
        introspect(
            &app,
            tokens["access_token"].as_str().unwrap(),
            &key,
            "https://ranxin.cc/mcp/"
        )
        .await["active"],
        false
    );
    let stored: (bool,) = sqlx::query_as(
        "SELECT EXISTS(SELECT 1 FROM oauth_tokens WHERE token_hash=$1 OR refresh_hash=$2)",
    )
    .bind(access)
    .bind(refresh)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(!stored.0, "Raw tokens must not be stored");
    let privileges:(bool,bool)=sqlx::query_as("SELECT has_schema_privilege(current_user,'public','CREATE'),has_table_privilege(current_user,'oauth_tokens','INSERT')")
        .fetch_one(&pool).await.unwrap();
    assert!(
        !privileges.0 && privileges.1,
        "OAuth must work with DML-only service privileges"
    );
    pool.close().await;
}
