use super::{model::ServiceRequest, service};
use crate::{
    config::Config,
    modules::{
        auth::model::AuthUser,
        oauth::model::Resource,
        project::model::{Project, ProjectStatus},
    },
    state::AppState,
};
use axum::{
    body::Body,
    http::{Request, StatusCode},
    Extension, Router,
};
use chrono::Utc;
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use tower::ServiceExt;
use tower_cookies::CookieManagerLayer;

fn project() -> Project {
    Project {
        id: 1,
        name: "demo".into(),
        display_name: "Demo".into(),
        domain: "blog.example.test".into(),
        extra_domains: json!(["alt.example.test"]),
        entry_service: "demo-entry".into(),
        entry_port: 80,
        health_path: "/api/health".into(),
        dependencies: json!([]),
        status: ProjectStatus::Registered,
        compose_file_path: "demo/docker-compose.yaml".into(),
        description: None,
        created_at: Utc::now(),
        updated_at: Utc::now(),
    }
}
fn request() -> ServiceRequest {
    ServiceRequest {
        project_id: 1,
        name: " Blog ".into(),
        server_name: "ranxin-blog".into(),
        endpoint: "https://blog.example.test/mcp/".into(),
        target: " PHOTO ".into(),
        resource: "https://blog.example.test/mcp/".into(),
        enabled: true,
        description: Some("  catalog  ".into()),
    }
}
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
        jwt_secret: "disposable-test-signing-material-only".into(),
        jwt_expiry_hours: 1,
        jwt_issuer: "mcp-test".into(),
        aes_key: None,
        oauth_issuer: "https://control.example.test".into(),
        public_url: "https://control.example.test".into(),
        oauth_resources: vec![Resource {
            name: "Blog".into(),
            resource: "https://blog.example.test/mcp/".into(),
            scopes: vec!["blog:read".into(), "photo:read".into()],
        }],
    }
}
pub(crate) fn lazy_state() -> AppState {
    AppState::new(
        PgPoolOptions::new()
            .acquire_timeout(std::time::Duration::from_millis(500))
            .connect_lazy("postgres://test@127.0.0.1:9/unreachable")
            .unwrap(),
        config(),
    )
}
pub(crate) async fn send(
    app: &Router,
    method: &str,
    uri: &str,
    body: Value,
) -> axum::response::Response {
    app.clone()
        .oneshot(
            Request::builder()
                .method(method)
                .uri(uri)
                .header("content-type", "application/json")
                .body(Body::from(body.to_string()))
                .unwrap(),
        )
        .await
        .unwrap()
}

#[test]
fn registration_normalizes_target_and_accepts_project_alias() {
    let r = service::normalize(&request(), &project()).unwrap();
    assert_eq!(r.name, "Blog");
    assert_eq!(r.target, "photo");
    assert_eq!(r.description.as_deref(), Some("catalog"));
    let mut r = request();
    r.endpoint = "https://alt.example.test/mcp/photo".into();
    assert!(service::normalize(&r, &project()).is_ok());
}
#[test]
fn registration_rejects_foreign_hosts_credentials_paths_and_secret_fields() {
    for endpoint in [
        "http://blog.example.test/mcp/",
        "https://other.example.test/mcp/",
        "https://blog.example.test.evil.test/mcp/",
        "https://user:password@blog.example.test/mcp/",
        "https://blog.example.test:8443/mcp/",
        "https://127.0.0.1/mcp/",
        "https://blog.example.test/api/",
        "https://blog.example.test/mcp/?key=example",
        "https://blog.example.test/mcp/#fragment",
        "https://blog.example.test/mcp/%2fapi",
        "https://blog.example.test/mcp/../api/",
    ] {
        let mut r = request();
        r.endpoint = endpoint.into();
        assert!(service::normalize(&r, &project()).is_err(), "{endpoint}");
    }
    let mut value = serde_json::to_value(request()).unwrap();
    value["api_key"] = json!("not-a-real-key");
    assert!(serde_json::from_value::<ServiceRequest>(value).is_err());
    let mut r = request();
    r.resource = "https://foreign.example.test/mcp/".into();
    assert!(service::normalize(&r, &project()).is_err());
    let mut r = request();
    r.server_name = "../unsafe".into();
    assert!(service::normalize(&r, &project()).is_err());
    let mut r = request();
    r.target = "photo\r\nx-api-key: invalid".into();
    assert!(service::normalize(&r, &project()).is_err());
}
#[test]
fn legacy_connection_targets_follow_authorization_resource_configuration() {
    let targets = service::configured_targets(&config().oauth_resources);
    assert_eq!(targets.len(), 2);
    assert_eq!(targets[0].endpoint, "https://blog.example.test/mcp/");
    assert_eq!(targets[0].target, "");
    assert_eq!(targets[1].target, "photo");
    assert_eq!(targets[1].resource, targets[0].resource);
    assert!(!targets[0].registered);
    assert!(service::configured_targets(&[]).is_empty());
}
#[tokio::test]
async fn production_management_routes_are_hidden_and_legacy_handlers_reject_writes() {
    let state = lazy_state();
    let app = crate::router::app_routes(state.clone())
        .with_state(state.clone())
        .layer(CookieManagerLayer::new());
    for path in [
        "/api/mcp/services",
        "/api/mcp/services/1",
        "/api/mcp/tools",
        "/api/mcp/connection-targets",
    ] {
        assert_eq!(
            send(&app, "GET", path, Value::Null).await.status(),
            StatusCode::NOT_FOUND,
            "{path}"
        );
    }
    // Inject an already authenticated low-privilege subject to isolate handler authorization.
    for role in ["viewer", "admin"] {
        let app = super::routes()
            .layer(Extension(AuthUser {
                user_id: 1,
                username: "subject".into(),
                role: role.into(),
            }))
            .with_state(state.clone());
        for (method, path) in [
            ("POST", "/services"),
            ("PUT", "/services/1"),
            ("DELETE", "/services/1"),
        ] {
            assert_eq!(
                send(&app, method, path, serde_json::to_value(request()).unwrap())
                    .await
                    .status(),
                StatusCode::FORBIDDEN
            );
        }
    }
}

#[tokio::test]
#[ignore = "requires MCP_TEST_DATABASE_URL pointing to a disposable, initialized local ranxin_mcp_test database"]
async fn postgres_registration_audit_and_migration_replay() {
    let uri =
        std::env::var("MCP_TEST_DATABASE_URL").expect("Set the explicitly disposable database URL");
    let parsed = url::Url::parse(&uri).unwrap();
    assert!(
        matches!(parsed.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"))
            && parsed.path() == "/ranxin_mcp_test",
        "Refusing a nonlocal or non-disposable database"
    );
    let pool = PgPoolOptions::new().connect(&uri).await.unwrap();
    let migration = include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../infra/ranxin-data/migrations/control/V__1.5.0__mcp_registry.sql"
    ));
    sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    let suffix = uuid::Uuid::new_v4().simple().to_string();
    let domain = format!("{suffix}.example.test");
    let project_id:i32=sqlx::query_scalar("INSERT INTO projects(name,display_name,domain,entry_service,compose_file_path) VALUES($1,'MCP test',$2,'mcp-test-entry','test/docker-compose.yaml') RETURNING id")
        .bind(format!("mcp-{suffix}")).bind(&domain).fetch_one(&pool).await.unwrap();
    let mut r = request();
    r.project_id = project_id;
    r.target = String::new();
    r.server_name = format!("test-{suffix}");
    r.endpoint = format!("https://{domain}/mcp/");
    r.resource = r.endpoint.clone();
    let app = super::routes()
        .layer(Extension(AuthUser {
            user_id: 1,
            username: "mcp-integration-test".into(),
            role: "super_admin".into(),
        }))
        .with_state(AppState::new(pool.clone(), config()));
    let response = send(&app, "POST", "/services", serde_json::to_value(&r).unwrap()).await;
    assert_eq!(response.status(), StatusCode::CREATED);
    let body: Value =
        serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap();
    let created = service::get(&pool, body["data"]["id"].as_i64().unwrap())
        .await
        .unwrap();
    assert_eq!(created.tool_count, 0);
    assert_eq!(created.sync_status, "never");
    assert_eq!(
        send(&app, "POST", "/services", serde_json::to_value(&r).unwrap())
            .await
            .status(),
        StatusCode::CONFLICT
    );
    sqlx::query("INSERT INTO mcp_tools(service_id,name,input_schema) VALUES($1,'test_tool',$2)")
        .bind(created.id)
        .bind(json!({"type":"object"}))
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE mcp_services SET sync_status='ok',last_synced_at=NOW() WHERE id=$1")
        .bind(created.id)
        .execute(&pool)
        .await
        .unwrap();
    r.enabled = false;
    r.name = "Edited registration".into();
    r.endpoint = format!("https://{domain}/mcp/revised/");
    assert_eq!(
        send(
            &app,
            "PUT",
            &format!("/services/{}", created.id),
            serde_json::to_value(&r).unwrap()
        )
        .await
        .status(),
        StatusCode::OK
    );
    sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    let preserved = service::get(&pool, created.id).await.unwrap();
    assert_eq!(preserved.name, "Edited registration");
    assert!(!preserved.enabled);
    assert_eq!(preserved.sync_status, "stale");
    let snapshots = service::tools(&pool, Some(created.id)).await.unwrap();
    assert_eq!(snapshots.len(), 1);
    assert!(snapshots[0].snapshot_stale);
    assert_eq!(
        send(
            &app,
            "GET",
            &format!("/services/{}", created.id),
            Value::Null
        )
        .await
        .status(),
        StatusCode::OK
    );
    let count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM audit_logs WHERE target_type='mcp_service' AND target_id=$1",
    )
    .bind(created.id.to_string())
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(count, 2);
    let resources = vec![Resource {
        name: "Disabled".into(),
        resource: r.endpoint.clone(),
        scopes: vec!["blog:read".into()],
    }];
    assert!(!service::connection_targets(&pool, &resources)
        .await
        .unwrap()
        .iter()
        .any(|t| t.endpoint == r.endpoint));
    let mut failed = r.clone();
    failed.server_name = format!("rollback-{suffix}");
    failed.target = "rollback".into();
    let bad_ctx = crate::extractors::AuditContext {
        operator: Some("x".repeat(129)),
        ip_address: None,
    };
    assert!(service::create(&pool, failed.clone(), &bad_ctx)
        .await
        .is_err());
    let rolled_back: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM mcp_services WHERE server_name=$1")
            .bind(&failed.server_name)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(rolled_back, 0);
    assert_eq!(
        send(
            &app,
            "DELETE",
            &format!("/services/{}", created.id),
            Value::Null
        )
        .await
        .status(),
        StatusCode::OK
    );
    assert_eq!(
        send(
            &app,
            "GET",
            &format!("/services/{}", created.id),
            Value::Null
        )
        .await
        .status(),
        StatusCode::NOT_FOUND
    );
    assert!(service::tools(&pool, Some(created.id))
        .await
        .unwrap()
        .is_empty());
    let audit_count: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM audit_logs WHERE target_type='mcp_service' AND target_id=$1",
    )
    .bind(created.id.to_string())
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(audit_count, 3);
    sqlx::query("DELETE FROM projects WHERE id=$1")
        .bind(project_id)
        .execute(&pool)
        .await
        .unwrap();
    pool.close().await;
}

#[tokio::test]
#[ignore = "requires disposable local MCP_TEST_DATABASE_URL"]
async fn governance_scope_revocation_snapshot_and_audit_contracts() {
    use super::{governance as g, security as sec};
    use crate::modules::api_key::{
        model::{CreateApiKeyRequest, KeyGrant},
        policy, service as keys,
    };
    let uri = std::env::var("MCP_TEST_DATABASE_URL").unwrap();
    let parsed = url::Url::parse(&uri).unwrap();
    assert_eq!(parsed.host_str(), Some("127.0.0.1"));
    assert_eq!(parsed.path(), "/ranxin_mcp_test");
    let pool = PgPoolOptions::new().connect(&uri).await.unwrap();
    let migration = include_str!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../../infra/ranxin-data/migrations/control/V__1.6.0__mcp_governance.sql"
    ));
    sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    let suffix = uuid::Uuid::new_v4().simple().to_string();
    let domain = format!("{suffix}.example.test");
    let uid:i32=sqlx::query_scalar("INSERT INTO users(username,password_hash,role) VALUES($1,'unused','super_admin') RETURNING id").bind(format!("gov-{suffix}")).fetch_one(&pool).await.unwrap();
    let pid:i32=sqlx::query_scalar("INSERT INTO projects(name,display_name,domain,entry_service,compose_file_path) VALUES($1,'Governance test',$2,'mcp-test-entry','test/compose.yaml') RETURNING id").bind(format!("gov-{suffix}")).bind(&domain).fetch_one(&pool).await.unwrap();
    let mut r = request();
    r.project_id = pid;
    r.server_name = format!("gov-{suffix}");
    r.target = String::new();
    r.endpoint = format!("https://{domain}/mcp/");
    r.resource = r.endpoint.clone();
    let ctx = crate::extractors::AuditContext {
        operator: Some("governance-test".into()),
        ip_address: None,
    };
    let service = service::create(&pool, r.clone(), &ctx).await.unwrap();
    let mut cfg = config();
    cfg.oauth_resources.push(Resource {
        name: "Governance test".into(),
        resource: r.resource.clone(),
        scopes: vec!["blog:read".into(), "blog:write".into()],
    });
    let state = AppState::new(pool.clone(), cfg);
    let user = AuthUser {
        user_id: uid,
        username: format!("gov-{suffix}"),
        role: "super_admin".into(),
    };
    let management = super::routes()
        .layer(Extension(user.clone()))
        .with_state(state.clone());
    let public = super::public_routes().with_state(state.clone());
    let key = policy::create(
        &state,
        CreateApiKeyRequest {
            client_name: "readonly-agent".into(),
            policy_mode: "scoped".into(),
            grants: vec![KeyGrant {
                resource: r.resource.clone(),
                target: "".into(),
                scopes: vec!["blog:read".into()],
            }],
            expires_at: None,
        },
        uid,
        &ctx,
    )
    .await
    .unwrap();
    assert!(
        !keys::verify_api_key(&pool, &key.api_key, None, None)
            .await
            .unwrap()
            .valid,
        "contextless verification cannot bypass scoped grants"
    );
    async fn auth(
        state: &AppState,
        key: &str,
        resource: &str,
        target: &str,
        tool: &str,
    ) -> Result<Value, crate::error::AppError> {
        sec::authorize(
            state,
            sec::AuthorizeRequest {
                credential: sec::Credential {
                    kind: "api_key".into(),
                    value: key.into(),
                },
                resource: resource.into(),
                target: target.into(),
                method: "tools/call".into(),
                tool: tool.into(),
            },
        )
        .await
    }
    assert!(
        auth(&state, &key.api_key, &r.resource, "", "delete_document")
            .await
            .is_err()
    );
    assert!(auth(
        &state,
        &key.api_key,
        &r.resource,
        "photo",
        "list_photo_diaries"
    )
    .await
    .is_err());
    assert!(auth(
        &state,
        &key.api_key,
        "https://else.example.test/mcp/",
        "",
        "list_documents"
    )
    .await
    .is_err());
    let allowed = auth(&state, &key.api_key, &r.resource, "", "list_documents")
        .await
        .unwrap();
    let backend = allowed["backend_token"].as_str().unwrap();
    assert!(sec::backend_verify(
        &state,
        sec::BackendRequest {
            token: backend.into(),
            backend: "view".into(),
            method: "GET".into(),
            path: "/api/docs".into()
        }
    )
    .await
    .is_ok());
    assert!(sec::backend_verify(
        &state,
        sec::BackendRequest {
            token: backend.into(),
            backend: "view".into(),
            method: "DELETE".into(),
            path: "/api/docs/item".into()
        }
    )
    .await
    .is_err());
    let rotated = policy::rotate(&state, key.id, &ctx).await.unwrap();
    assert!(sec::delegation(&state, backend).await.is_err());
    assert!(
        auth(&state, &key.api_key, &r.resource, "", "list_documents")
            .await
            .is_err()
    );
    sqlx::query("UPDATE api_keys SET expires_at=NOW()-INTERVAL '1 second' WHERE id=$1")
        .bind(rotated.id)
        .execute(&pool)
        .await
        .unwrap();
    assert!(
        auth(&state, &rotated.api_key, &r.resource, "", "list_documents")
            .await
            .is_err()
    );
    sqlx::query("UPDATE api_keys SET expires_at=NOW()+INTERVAL '1 day' WHERE id=$1")
        .bind(rotated.id)
        .execute(&pool)
        .await
        .unwrap();
    let tid:i64=sqlx::query_scalar("INSERT INTO mcp_tools(service_id,name,input_schema,required_scopes) VALUES($1,'list_documents',$2,ARRAY['blog:read']) RETURNING id").bind(service.id).bind(json!({"type":"object"})).fetch_one(&pool).await.unwrap();
    sqlx::query("UPDATE mcp_services SET sync_status='ok' WHERE id=$1")
        .bind(service.id)
        .execute(&pool)
        .await
        .unwrap();
    let response=send(&management,"POST","/profiles",json!({"slug":format!("test-{suffix}"),"name":"Readonly profile","enabled":true,"tool_ids":[tid]})).await;
    assert_eq!(response.status(), StatusCode::CREATED);
    let body: Value =
        serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap();
    let profile_id = body["data"]["id"].as_i64().unwrap();
    let resource = g::profile_resource(&state, profile_id).await.unwrap();
    let profilekey = policy::create(
        &state,
        CreateApiKeyRequest {
            client_name: "profile-agent".into(),
            policy_mode: "scoped".into(),
            grants: vec![KeyGrant {
                resource: resource.clone(),
                target: "".into(),
                scopes: vec!["blog:read".into()],
            }],
            expires_at: None,
        },
        uid,
        &ctx,
    )
    .await
    .unwrap();
    let mut h = axum::http::HeaderMap::new();
    h.insert("x-runtime-key", state.runtime_key.parse().unwrap());
    let plan = g::plan(
        axum::extract::State(state.clone()),
        h.clone(),
        axum::Json(g::PlanRequest {
            profile: format!("test-{suffix}"),
            credential: sec::Credential {
                kind: "api_key".into(),
                value: profilekey.api_key.clone(),
            },
            method: "tools/call".into(),
            tool: format!("{}__list_documents", r.server_name),
            query: "".into(),
        }),
    )
    .await
    .unwrap()
    .0;
    let delegated = plan["data"]["remote"]["token"].as_str().unwrap();
    let authorized = sec::authorize(
        &state,
        sec::AuthorizeRequest {
            credential: sec::Credential {
                kind: "delegation".into(),
                value: delegated.into(),
            },
            resource: r.resource.clone(),
            target: "".into(),
            method: "tools/call".into(),
            tool: "list_documents".into(),
        },
    )
    .await
    .unwrap();
    let token = authorized["backend_token"].as_str().unwrap();
    assert!(sec::backend_verify(
        &state,
        sec::BackendRequest {
            token: token.into(),
            backend: "view".into(),
            method: "GET".into(),
            path: "/api/docs".into()
        }
    )
    .await
    .is_ok());
    sqlx::query("DELETE FROM mcp_profile_tools WHERE profile_id=$1")
        .bind(profile_id)
        .execute(&pool)
        .await
        .unwrap();
    assert!(
        sec::delegation(&state, token).await.is_err(),
        "membership removal revokes derived call"
    );
    let denied = send(&public, "POST", "/internal/mcp/jobs/claim", json!({})).await;
    assert_eq!(denied.status(), StatusCode::UNAUTHORIZED);
    let job = g::enqueue(&state, service.id, Some(uid)).await.unwrap();
    let lease = "test-disposable-lease";
    sqlx::query("UPDATE mcp_sync_jobs SET status='running',lease_hash=$2,lease_expires_at=NOW()+INTERVAL '1 minute' WHERE id=$1").bind(job).bind(crate::modules::oauth::service::hash(lease)).execute(&pool).await.unwrap();
    let invalid = g::snapshot(
        axum::extract::State(state.clone()),
        h.clone(),
        axum::extract::Path(job),
        axum::Json(g::Snapshot {
            lease: lease.into(),
            protocol_version: Some("2025-03-26".into()),
            tools: vec![json!({"name":"bad","inputSchema":false})],
            error_code: None,
        }),
    )
    .await;
    assert!(invalid.is_err());
    assert_eq!(
        service::tools(&pool, Some(service.id)).await.unwrap().len(),
        1
    );
    let _ = g::snapshot(
        axum::extract::State(state.clone()),
        h,
        axum::extract::Path(job),
        axum::Json(g::Snapshot {
            lease: lease.into(),
            protocol_version: Some("2025-03-26".into()),
            tools: vec![json!({"name":"list_documents","inputSchema":{"type":"object"}})],
            error_code: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(
        service::tools(&pool, Some(service.id)).await.unwrap()[0].id,
        tid
    );
    sqlx::raw_sql(migration).execute(&pool).await.unwrap();
    let reread = keys::list_api_keys(&pool).await.unwrap();
    assert!(reread
        .iter()
        .any(|k| k.id == rotated.id && k.policy_mode == "scoped"));
    let badctx = crate::extractors::AuditContext {
        operator: Some("x".repeat(129)),
        ip_address: None,
    };
    assert!(policy::revoke(&pool, rotated.id, &badctx).await.is_err());
    assert!(
        auth(&state, &rotated.api_key, &r.resource, "", "list_documents")
            .await
            .is_ok()
    );
    policy::revoke(&pool, rotated.id, &ctx).await.unwrap();
    assert!(
        auth(&state, &rotated.api_key, &r.resource, "", "list_documents")
            .await
            .is_err()
    );
    policy::revoke(&pool, profilekey.id, &ctx).await.unwrap();
    let root = keys::rotate_root_key(&pool, Some(uid as i64), None, &ctx)
        .await
        .unwrap();
    let source = sec::subject(
        &state,
        &sec::Credential {
            kind: "api_key".into(),
            value: root.api_key.clone(),
        },
        &r.resource,
        "",
    )
    .await
    .unwrap();
    let mut bootstrap = r.clone();
    bootstrap.endpoint = format!("https://{domain}/mcp/bootstrap");
    bootstrap.resource = bootstrap.endpoint.clone();
    bootstrap.server_name = format!("bootstrap-{suffix}");
    let bootstrap = service::create(&pool, bootstrap, &ctx).await.unwrap();
    let probe = sec::mint(
        &state,
        &source,
        Some(bootstrap.id),
        None,
        &bootstrap.resource,
        "",
        "",
        &[],
        "catalog",
    )
    .await
    .unwrap();
    let catalog_only = sec::authorize(
        &state,
        sec::AuthorizeRequest {
            credential: sec::Credential {
                kind: "delegation".into(),
                value: probe.clone(),
            },
            resource: bootstrap.resource.clone(),
            target: "".into(),
            method: "tools/list".into(),
            tool: "".into(),
        },
    )
    .await
    .unwrap();
    assert!(catalog_only["allowed_tools"].is_null());
    assert!(catalog_only["backend_token"].is_null());
    assert!(sec::authorize(
        &state,
        sec::AuthorizeRequest {
            credential: sec::Credential {
                kind: "delegation".into(),
                value: probe
            },
            resource: bootstrap.resource.clone(),
            target: "".into(),
            method: "tools/call".into(),
            tool: "unknown_tool".into()
        }
    )
    .await
    .is_err());
    assert!(auth(
        &state,
        &root.api_key,
        &bootstrap.resource,
        "",
        "unknown_tool"
    )
    .await
    .is_err());
    service::unregister(&pool, bootstrap.id, &ctx)
        .await
        .unwrap();
    let catalog = sec::mint(
        &state,
        &source,
        Some(service.id),
        None,
        &r.resource,
        "",
        "",
        &[],
        "catalog",
    )
    .await
    .unwrap();
    assert!(sec::authorize(
        &state,
        sec::AuthorizeRequest {
            credential: sec::Credential {
                kind: "delegation".into(),
                value: catalog.clone()
            },
            resource: r.resource.clone(),
            target: "".into(),
            method: "tools/call".into(),
            tool: "list_documents".into()
        }
    )
    .await
    .is_err());
    assert!(
        keys::rotate_root_key(&pool, Some(uid as i64), None, &badctx)
            .await
            .is_err()
    );
    assert!(keys::authenticate_key(&pool, &root.api_key, None, None)
        .await
        .unwrap()
        .is_some());
    let _ = keys::rotate_root_key(&pool, Some(uid as i64), None, &ctx)
        .await
        .unwrap();
    assert!(
        sec::delegation(&state, &catalog).await.is_err(),
        "Root rotation invalidates catalog delegations"
    );
    assert!(keys::authenticate_key(&pool, &root.api_key, None, None)
        .await
        .unwrap()
        .is_none());
    service::unregister(&pool, service.id, &ctx).await.unwrap();
    sqlx::query("DELETE FROM projects WHERE id=$1")
        .bind(pid)
        .execute(&pool)
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "requires isolated PG and local HTTP listeners"]
async fn runtime_real_postgres_sync_list_sse_call_and_revocation() {
    use super::{governance as g, security as sec};
    use crate::modules::api_key::{
        model::{CreateApiKeyRequest, KeyGrant},
        policy, service as keys,
    };
    use axum::{http::HeaderMap, response::IntoResponse, routing::any, Json};
    use std::sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    };
    let uri = std::env::var("MCP_TEST_DATABASE_URL").unwrap();
    let parsed = url::Url::parse(&uri).unwrap();
    assert_eq!(parsed.host_str(), Some("127.0.0.1"));
    assert_eq!(parsed.path(), "/ranxin_mcp_test");
    let pool = PgPoolOptions::new().connect(&uri).await.unwrap();
    let suffix = uuid::Uuid::new_v4().simple().to_string();
    let domain = format!("{suffix}.example.test");
    let uid:i32=sqlx::query_scalar("INSERT INTO users(username,password_hash,role) VALUES($1,'unused','super_admin') RETURNING id").bind(format!("runtime-{suffix}")).fetch_one(&pool).await.unwrap();
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let pid:i32=sqlx::query_scalar("INSERT INTO projects(name,display_name,domain,entry_service,entry_port,compose_file_path) VALUES($1,'Runtime test',$2,'mcp-test-entry',$3,'test/compose.yaml') RETURNING id").bind(format!("runtime-{suffix}")).bind(&domain).bind(port as i32).fetch_one(&pool).await.unwrap();
    let mut r = request();
    r.project_id = pid;
    r.server_name = format!("runtime-{suffix}");
    r.target = String::new();
    r.endpoint = format!("https://{domain}/mcp/");
    r.resource = r.endpoint.clone();
    let ctx = crate::extractors::AuditContext {
        operator: Some("runtime-test".into()),
        ip_address: None,
    };
    let service = service::create(&pool, r.clone(), &ctx).await.unwrap();
    let mut cfg = config();
    cfg.oauth_resources.push(Resource {
        name: "Runtime test".into(),
        resource: r.resource.clone(),
        scopes: vec!["blog:read".into(), "blog:write".into()],
    });
    let state = AppState::new(pool.clone(), cfg);
    // This disposable catalog credential is not a production Root rotation.
    let root = keys::create_api_key(&pool, "runtime-catalog", None, None)
        .await
        .unwrap();
    sqlx::query("UPDATE api_keys SET kind='root' WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM api_keys WHERE kind='root')").bind(root.id).execute(&pool).await.unwrap();
    let rootid: i64 = sqlx::query_scalar("SELECT id FROM api_keys WHERE kind='root'")
        .fetch_one(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE mcp_services SET sync_key_id=$2 WHERE id=$1")
        .bind(service.id)
        .bind(rootid)
        .execute(&pool)
        .await
        .unwrap();
    let count = Arc::new(AtomicUsize::new(0));
    let counter = count.clone();
    let resource = r.resource.clone();
    let expected_host = domain.clone();
    let downstream_state = state.clone();
    let downstream=Router::new().route("/mcp/",any(move |headers:HeaderMap,method:axum::http::Method,body:axum::body::Bytes|{let state=downstream_state.clone();let resource=resource.clone();let expected_host=expected_host.clone();let count=counter.clone();async move{
        assert_eq!(headers["host"],expected_host);if method==axum::http::Method::DELETE{return StatusCode::OK.into_response();}
        let rpc:Value=serde_json::from_slice(&body).unwrap();let method=rpc["method"].as_str().unwrap();let token=headers["authorization"].to_str().unwrap().trim_start_matches("Bearer ");
        if method=="server/discover"{return StatusCode::BAD_REQUEST.into_response();}
        let auth=sec::authorize(&state,sec::AuthorizeRequest{credential:sec::Credential{kind:"delegation".into(),value:token.into()},resource,target:"".into(),method:method.into(),tool:rpc["params"]["name"].as_str().unwrap_or("").into()}).await;
        let auth=match auth{Ok(v)=>v,Err(_)=>return StatusCode::FORBIDDEN.into_response()};
        if method=="notifications/initialized"{return StatusCode::ACCEPTED.into_response();}
        let result=match method{"initialize"=>return ([("mcp-session-id","disposable-session")],Json(json!({"jsonrpc":"2.0","id":rpc["id"],"result":{"protocolVersion":"2025-03-26","capabilities":{"tools":{}},"serverInfo":{"name":"test-peer","version":"1"}}}))).into_response(),
        "tools/list"=>{assert_eq!(headers["mcp-session-id"],"disposable-session");if rpc["params"]["cursor"]=="second"{json!({"tools":[{"name":"delete_document","inputSchema":{"type":"object"}}]})}else{let v=json!({"jsonrpc":"2.0","id":rpc["id"],"result":{"tools":[{"name":"list_documents","inputSchema":{"type":"object","properties":{"category":{"type":"string"}},"additionalProperties":false}}],"nextCursor":"second"}});return ([("content-type","text/event-stream")],format!("data:\r\n\r\ndata: {}\r\n\r\n",v)).into_response();}},
        "tools/call"=>{count.fetch_add(1,Ordering::SeqCst);if rpc["params"]["arguments"]["category"]=="slow"{tokio::time::sleep(std::time::Duration::from_secs(5)).await;}let v=sec::backend_verify(&state,sec::BackendRequest{token:auth["backend_token"].as_str().unwrap().into(),backend:"view".into(),method:"GET".into(),path:"/api/docs".into()}).await.unwrap();json!({"content":[{"type":"text","text":v["sub"]}]})},_=>return StatusCode::BAD_REQUEST.into_response()};
        ([("content-type","text/event-stream")],format!("data: {}\n\n",json!({"jsonrpc":"2.0","id":rpc["id"],"result":result}))).into_response()
    }}));
    let downstream_task =
        tokio::spawn(async move { axum::serve(listener, downstream).await.unwrap() });
    let control_listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let control_url = format!("http://{}", control_listener.local_addr().unwrap());
    let control = super::public_routes().with_state(state.clone());
    let control_task =
        tokio::spawn(async move { axum::serve(control_listener, control).await.unwrap() });
    let keypath = std::env::temp_dir().join(format!("ranxin-runtime-test-{suffix}.key"));
    std::fs::write(&keypath, state.runtime_key.as_bytes()).unwrap();
    let client = reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .resolve(
            "mcp-test-entry",
            std::net::SocketAddr::from(([127, 0, 0, 1], port)),
        )
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .unwrap();
    let runtime = ranxin_mcp_runtime::app(
        control_url,
        keypath.to_string_lossy().into(),
        "https://control.example.test".into(),
        client,
        true,
    );
    let job = g::enqueue(&state, service.id, Some(uid)).await.unwrap();
    let mut succeeded = false;
    for _ in 0..80 {
        let status: String = sqlx::query_scalar("SELECT status FROM mcp_sync_jobs WHERE id=$1")
            .bind(job)
            .fetch_one(&pool)
            .await
            .unwrap();
        if status == "succeeded" {
            succeeded = true;
            break;
        }
        assert_ne!(status, "failed", "sync failed");
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    assert!(succeeded, "worker must atomically collect both pages");
    let tools = service::tools(&pool, Some(service.id)).await.unwrap();
    assert_eq!(tools.len(), 2);
    let toolids: Vec<i64> = tools.iter().map(|t| t.id).collect();
    let slug = format!("runtime-{suffix}");
    let profileid: i64 = sqlx::query_scalar(
        "INSERT INTO mcp_profiles(slug,name) VALUES($1,'Runtime profile') RETURNING id",
    )
    .bind(&slug)
    .fetch_one(&pool)
    .await
    .unwrap();
    for tid in toolids {
        sqlx::query("INSERT INTO mcp_profile_tools(profile_id,tool_id) VALUES($1,$2)")
            .bind(profileid)
            .bind(tid)
            .execute(&pool)
            .await
            .unwrap();
    }
    let resource = g::profile_resource(&state, profileid).await.unwrap();
    let key = policy::create(
        &state,
        CreateApiKeyRequest {
            client_name: "runtime-reader".into(),
            policy_mode: "scoped".into(),
            grants: vec![KeyGrant {
                resource,
                target: "".into(),
                scopes: vec!["blog:read".into()],
            }],
            expires_at: None,
        },
        uid,
        &ctx,
    )
    .await
    .unwrap();
    async fn rpc(
        app: &Router,
        slug: &str,
        key: &str,
        method: &str,
        params: Value,
    ) -> (StatusCode, Value) {
        let res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/mcp/profiles/{slug}"))
                    .header("host", "control.example.test")
                    .header("x-api-key", key)
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({"jsonrpc":"2.0","id":1,"method":method,"params":params}).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = res.status();
        let bytes = res.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&bytes).unwrap())
    }
    let (status, list) = rpc(&runtime, &slug, &key.api_key, "tools/list", json!({})).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(list["result"]["tools"].as_array().unwrap().len(), 1);
    let name = list["result"]["tools"][0]["name"].as_str().unwrap();
    let (status, result) = rpc(
        &runtime,
        &slug,
        &key.api_key,
        "tools/call",
        json!({"name":name,"arguments":{}}),
    )
    .await;
    assert_eq!(status, StatusCode::OK, "{result}");
    assert_eq!(
        result["result"]["content"][0]["text"],
        format!("runtime-{suffix}")
    );
    assert_eq!(count.load(Ordering::SeqCst), 1);
    assert_eq!(
        rpc(
            &runtime,
            &slug,
            &key.api_key,
            "tools/call",
            json!({"name":format!("{}__delete_document",r.server_name),"arguments":{}})
        )
        .await
        .0,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        rpc(
            &runtime,
            &slug,
            &key.api_key,
            "tools/call",
            json!({"name":name,"arguments":{"category":123}})
        )
        .await
        .0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        count.load(Ordering::SeqCst),
        1,
        "invalid arguments and denied writes must never reach peer"
    );
    let running_app = runtime.clone();
    let running_slug = slug.clone();
    let running_key = key.api_key.clone();
    let running_name = name.to_owned();
    let running = tokio::spawn(async move {
        rpc(
            &running_app,
            &running_slug,
            &running_key,
            "tools/call",
            json!({"name":running_name,"arguments":{"category":"slow"}}),
        )
        .await
    });
    for _ in 0..40 {
        if count.load(Ordering::SeqCst) == 2 {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
    }
    assert_eq!(count.load(Ordering::SeqCst), 2);
    let cancel=runtime.clone().oneshot(Request::builder().method("POST").uri(format!("/mcp/profiles/{slug}")).header("host","control.example.test").header("x-api-key",&key.api_key).header("content-type","application/json").body(Body::from(json!({"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":1}}).to_string())).unwrap()).await.unwrap();
    assert_eq!(cancel.status(), StatusCode::ACCEPTED);
    let cancelled = tokio::time::timeout(std::time::Duration::from_secs(2), running)
        .await
        .unwrap()
        .unwrap();
    assert_eq!(cancelled.1["error"]["code"], -32800);
    policy::revoke(&pool, key.id, &ctx).await.unwrap();
    assert_eq!(
        rpc(&runtime, &slug, &key.api_key, "tools/list", json!({}))
            .await
            .0,
        StatusCode::UNAUTHORIZED
    );
    let outcomes:Vec<(String,String)>=sqlx::query_as("SELECT authorization_status,execution_status FROM mcp_calls WHERE profile_id=$1 ORDER BY created_at").bind(profileid).fetch_all(&pool).await.unwrap();
    assert!(outcomes.contains(&("allowed".into(), "succeeded".into())));
    assert!(outcomes.contains(&("denied".into(), "skipped".into())));
    assert!(outcomes.contains(&("allowed".into(), "failed".into())));
    if std::env::var("MCP_UI_REVIEW").as_deref() == Ok("1") {
        use axum::routing::get;
        let review_user = AuthUser {
            user_id: uid,
            username: format!("runtime-{suffix}"),
            role: "super_admin".into(),
        };
        let me = review_user.clone();
        let review = Router::new()
            .nest("/api/mcp", super::routes())
            .nest(
                "/api/api-keys",
                crate::modules::api_key::management_routes(),
            )
            .nest("/api/projects", crate::modules::project::routes())
            .route(
                "/api/auth/me",
                get(move || {
                    let me = me.clone();
                    async move { Json(json!({"success":true,"data":me})) }
                }),
            )
            .route(
                "/api/oauth/grants/resources",
                get(crate::modules::oauth::handler::resources),
            )
            .route(
                "/api/oauth/grants",
                get(|| async { Json(json!({"success":true,"data":[]})) }),
            )
            .layer(Extension(review_user))
            .with_state(state.clone());
        let listener = tokio::net::TcpListener::bind("127.0.0.1:8877")
            .await
            .unwrap();
        let review_task = tokio::spawn(async move { axum::serve(listener, review).await.unwrap() });
        println!("Isolated review API ready on 127.0.0.1:8877; temporary test identity, real disposable PostgreSQL.");
        let stop = std::env::temp_dir().join("ranxin-mcp-review.stop");
        for _ in 0..1200 {
            if stop.exists() {
                let _ = std::fs::remove_file(&stop);
                break;
            }
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
        }
        review_task.abort();
    }
    control_task.abort();
    downstream_task.abort();
    std::fs::remove_file(keypath).unwrap();
    service::unregister(&pool, service.id, &ctx).await.unwrap();
}

#[test]
fn backend_paths_accept_real_slugs_and_reject_reserved_routes_and_encoding_bypasses() {
    use super::security::backend_path as ok;
    for path in [
        "/api/docs/rust/hello-world",
        "/api/docs/web/vue3-%E6%A1%86%E6%9E%B6",
        "/api/docs/分类/中文文档",
    ] {
        assert!(ok("read_document", "view", "GET", path), "{path}");
        assert!(ok("update_document", "view", "PUT", path));
    }
    assert!(ok(
        "restore_document",
        "view",
        "PUT",
        "/api/docs/分类/文章/restore"
    ));
    assert!(!ok(
        "restore_document",
        "view",
        "POST",
        "/api/docs/x/restore"
    ));
    assert!(ok(
        "rollback_document",
        "view",
        "POST",
        "/api/docs/cat/item/rollback"
    ));
    assert!(ok(
        "list_document_versions",
        "view",
        "GET",
        "/api/docs/cat/item/versions"
    ));
    for path in [
        "/api/docs/recycle-bin",
        "/api/docs/cat/doc/purge",
        "/api/docs/cat/doc/deleted",
        "/api/docs/cat/doc/versions/2",
        "/api/docs/a%2Fb",
        "/api/docs/%252fadmin",
        "/api/docs/%2e%2e/api-keys",
        "/api/docs/%FF",
    ] {
        assert!(!ok("read_document", "view", "GET", path), "{path}");
        assert!(!ok("delete_document", "view", "DELETE", path));
    }
    assert!(ok(
        "search_project_knowledge",
        "memory",
        "POST",
        "/api/projects/中文/search"
    ));
    assert!(!ok(
        "search_project_knowledge",
        "memory",
        "GET",
        "/api/projects/demo/search"
    ));
}

#[test]
fn skill_transfer_delegations_are_method_and_tool_specific() {
    let draft = "/api/skill-transfers/drafts/1.2.3/sample.skill";
    let release = "/api/skill-transfers/releases/sample/1.2.3";
    let allowed = super::security::backend_path;
    assert!(allowed("upload_skill", "skill", "PUT", draft));
    assert!(allowed("export_skill", "skill", "GET", release));
    assert!(!allowed("upload_skill", "skill", "GET", release));
    assert!(!allowed("export_skill", "skill", "PUT", draft));
    assert!(!allowed("load_skill", "skill", "GET", release));
    assert!(!allowed(
        "upload_skill",
        "skill",
        "POST",
        "/api/skills/revisions/id/publish"
    ));
}
#[test]
fn skill_registry_uses_canonical_resource_with_trailing_slash_endpoint() {
    let mut project = project();
    project.domain = "skill.ranxin.cc".into();
    let mut input = request();
    input.endpoint = "https://skill.ranxin.cc/mcp/".into();
    input.resource = input.endpoint.clone();
    input.target = String::new();
    let registered = service::normalize(&input, &project).unwrap();
    assert_eq!(registered.endpoint, "https://skill.ranxin.cc/mcp/");
    assert_eq!(registered.resource, "https://skill.ranxin.cc/mcp");
}
