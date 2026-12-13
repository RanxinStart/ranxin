use super::tests::config;
use crate::state::AppState;
use axum::{
    body::{to_bytes, Body},
    http::{Request, StatusCode},
    routing::post,
    Json, Router,
};
use serde_json::{json, Value};
use std::sync::Arc;
use tower::ServiceExt;

#[tokio::test]
async fn remote_mcp_checks_identity_origin_and_tool_access() {
    let control = Router::new().route(
        "/api/mcp/authorize",
        post(|Json(request): Json<Value>| async move {
            assert_eq!(request["resource"], "https://skill.ranxin.cc/mcp");
            match request["credential"]["value"].as_str() {
                Some("test-read") => (
                    StatusCode::OK,
                    Json(json!({
                        "active": true, "allowed_tools": ["search_skills"]
                    })),
                ),
                Some("mcpd_catalog_fixture") => (
                    StatusCode::OK,
                    Json(json!({"active": true, "allowed_tools": null, "role": "service"})),
                ),
                Some("test-forbidden") => (StatusCode::FORBIDDEN, Json(json!({}))),
                _ => (StatusCode::UNAUTHORIZED, Json(json!({}))),
            }
        }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let service = tokio::spawn(async move { axum::serve(listener, control).await.unwrap() });
    let app = crate::modules::mcp::routes().with_state(AppState {
        config: Arc::new(config(format!("http://{address}"))),
        pool: sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://localhost:9/unreachable")
            .unwrap(),
        http: reqwest::Client::new(),
        package_jobs: Arc::new(tokio::sync::Semaphore::new(1)),
        signer: None,
    });
    let request = |host: &str, origin: Option<&str>, key: Option<&str>, rpc: Value| {
        let mut builder = Request::builder()
            .method("POST")
            .uri("/mcp")
            .header("host", host)
            .header("content-type", "application/json")
            .header("accept", "application/json, text/event-stream");
        if let Some(origin) = origin {
            builder = builder.header("origin", origin);
        }
        if let Some(key) = key {
            builder = if key.starts_with("mcpd_") {
                builder.header("authorization", format!("Bearer {key}"))
            } else {
                builder.header("x-api-key", key)
            };
        }
        app.clone()
            .oneshot(builder.body(Body::from(rpc.to_string())).unwrap())
    };
    let host = "skill.ranxin.cc";
    let list = json!({"jsonrpc":"2.0","id":2,"method":"tools/list"});
    for (host, origin, key, expected) in [
        (
            "other.example.org",
            None,
            Some("test-read"),
            StatusCode::MISDIRECTED_REQUEST,
        ),
        (
            host,
            Some("https://other.example.org"),
            Some("test-read"),
            StatusCode::FORBIDDEN,
        ),
        (host, None, None, StatusCode::UNAUTHORIZED),
        (host, None, Some("test-revoked"), StatusCode::UNAUTHORIZED),
        (host, None, Some("test-forbidden"), StatusCode::FORBIDDEN),
    ] {
        assert_eq!(
            request(host, origin, key, list.clone())
                .await
                .unwrap()
                .status(),
            expected
        );
    }
    let init = json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{
        "protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}
    }});
    assert_eq!(
        request(host, None, Some("test-read"), init)
            .await
            .unwrap()
            .status(),
        StatusCode::OK
    );
    let catalog = request(host, None, Some("mcpd_catalog_fixture"), list.clone())
        .await
        .unwrap();
    let catalog: Value =
        serde_json::from_slice(&to_bytes(catalog.into_body(), 32 * 1024).await.unwrap()).unwrap();
    let tools = catalog["result"]["tools"].as_array().unwrap();
    assert_eq!(tools.len(), 5);
    assert!(tools.iter().any(|tool| tool["name"] == "upload_skill"));
    let response = request(host, None, Some("test-read"), list).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let content: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 8192).await.unwrap()).unwrap();
    assert_eq!(content["result"]["tools"].as_array().unwrap().len(), 1);
    assert_eq!(content["result"]["tools"][0]["name"], "search_skills");
    let description = content["result"]["tools"][0]["description"]
        .as_str()
        .unwrap();
    for tag in ranxin_skill::tags::TAGS {
        assert!(description.contains(tag.id) && description.contains(tag.label));
    }
    let denied = json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"load_skill","arguments":{"name":"hello"}}});
    assert_eq!(
        request(host, None, Some("test-read"), denied)
            .await
            .unwrap()
            .status(),
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        request(
            host,
            None,
            Some("mcpd_catalog_fixture"),
            json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"upload_skill"}})
        )
        .await
        .unwrap()
        .status(),
        StatusCode::FORBIDDEN
    );
    let call = json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"search_skills","arguments":{"query":"x".repeat(257)}}});
    let response = request(host, None, Some("test-read"), call).await.unwrap();
    let content: Value =
        serde_json::from_slice(&to_bytes(response.into_body(), 8192).await.unwrap()).unwrap();
    assert_eq!(content["result"]["isError"], true);
    assert_eq!(content["result"]["content"][0]["text"], "搜索词过长");
    service.abort();
}

#[tokio::test]
async fn upload_tool_returns_transfer_metadata_and_uses_a_raw_http_body() {
    let control = Router::new()
        .route(
            "/api/mcp/authorize",
            post(|Json(request): Json<Value>| async move {
                assert_eq!(request["tool"], "upload_skill");
                Json(json!({
                    "active": true, "allowed_tools": ["upload_skill"], "role": "admin",
                    "user_id": 42, "backend_token": "mcpd_test_upload"
                }))
            }),
        )
        .route(
            "/api/mcp/backend/verify",
            post(|Json(request): Json<Value>| async move {
                if request["token"] != "mcpd_test_upload" || request["method"] != "PUT" {
                    return (StatusCode::FORBIDDEN, Json(json!({})));
                }
                assert_eq!(
                    request["path"],
                    "/api/skill-transfers/drafts/1.0.0/sample.skill"
                );
                (
                    StatusCode::OK,
                    Json(json!({
                        "active": true, "resource": "https://skill.ranxin.cc/mcp",
                        "user_id": 42, "role": "admin"
                    })),
                )
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    let service = tokio::spawn(async move { axum::serve(listener, control).await.unwrap() });
    let app = crate::modules::mcp::routes().with_state(AppState {
        config: Arc::new(config(format!("http://{address}"))),
        pool: sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://localhost:9/unreachable")
            .unwrap(),
        http: reqwest::Client::new(),
        package_jobs: Arc::new(tokio::sync::Semaphore::new(1)),
        signer: None,
    });

    let tool_call = Request::builder().method("POST").uri("/mcp")
        .header("host", "skill.ranxin.cc")
        .header("content-type", "application/json")
        .header("accept", "application/json, text/event-stream")
        .header("x-api-key", "test-editor")
        .body(Body::from(json!({"jsonrpc":"2.0","id":5,"method":"tools/call",
            "params":{"name":"upload_skill","arguments":{"filename":"sample.skill","version":"1.0.0","tags":["development","testing"],"folder_id":"00000000-0000-0000-0000-000000000001"}}
        }).to_string())).unwrap();
    let result = app.clone().oneshot(tool_call).await.unwrap();
    assert_eq!(result.status(), StatusCode::OK);
    let envelope: Value =
        serde_json::from_slice(&to_bytes(result.into_body(), 8192).await.unwrap()).unwrap();
    let reply: Value =
        serde_json::from_str(envelope["result"]["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(reply["method"], "PUT");
    assert_eq!(
        reply["url"],
        "https://skill.ranxin.cc/api/skill-transfers/drafts/1.0.0/sample.skill?tags=development%2Ctesting&folder_id=00000000-0000-0000-0000-000000000001"
    );
    assert_eq!(reply["headers"]["Content-Type"], "application/octet-stream");
    let upload = |filename: &str, content_type: &str, bearer: &str| {
        app.clone().oneshot(
            Request::builder()
                .method("PUT")
                .uri(format!(
                    "/api/skill-transfers/drafts/1.0.0/{filename}?tags=development,testing&folder_id=00000000-0000-0000-0000-000000000001"
                ))
                .header("authorization", bearer)
                .header("content-type", content_type)
                .body(Body::from("not a ZIP"))
                .unwrap(),
        )
    };
    assert_eq!(
        upload(
            "sample.zip",
            "application/octet-stream",
            "Bearer mcpd_test_upload"
        )
        .await
        .unwrap()
        .status(),
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        upload(
            "sample.skill",
            "application/json",
            "Bearer mcpd_test_upload"
        )
        .await
        .unwrap()
        .status(),
        StatusCode::UNSUPPORTED_MEDIA_TYPE
    );
    assert_eq!(
        upload(
            "sample.skill",
            "application/octet-stream",
            "Bearer mcpd_revoked"
        )
        .await
        .unwrap()
        .status(),
        StatusCode::FORBIDDEN
    );
    let rejected = upload(
        "sample.skill",
        "application/octet-stream",
        "Bearer mcpd_test_upload",
    )
    .await
    .unwrap();
    assert_eq!(rejected.status(), StatusCode::BAD_REQUEST);
    let body = to_bytes(rejected.into_body(), 4096).await.unwrap();
    assert!(String::from_utf8_lossy(&body).contains("无效的 ZIP 文件"));
    service.abort();
}
