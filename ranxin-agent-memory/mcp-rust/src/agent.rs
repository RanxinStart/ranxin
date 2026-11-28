use std::{sync::Arc, time::Duration};

use axum::{
    body::Bytes,
    extract::{DefaultBodyLimit, State},
    http::{header, HeaderMap, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use serde_json::json;
use utoipa::{
    openapi::{
        security::{ApiKey, ApiKeyValue, SecurityScheme},
        server::Server,
    },
    ToSchema,
};
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::{client::BackendClient, tools::*};

#[derive(Clone)]
struct AgentState {
    control_url: String,
    http: reqwest::Client,
    backend: BackendClient,
}

struct AgentError(StatusCode, &'static str);

impl IntoResponse for AgentError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({"error": self.1}))).into_response()
    }
}

#[derive(Deserialize)]
struct Delegation {
    token: String,
}

#[derive(ToSchema, serde::Serialize)]
struct ToolResult {
    result: String,
}

async fn authorize(
    state: &AgentState,
    uri: &Uri,
    headers: &HeaderMap,
    body: Bytes,
    tool: &str,
) -> Result<String, AgentError> {
    if uri.query().is_some() {
        return Err(AgentError(
            StatusCode::BAD_REQUEST,
            "参数必须放在 JSON 请求体中",
        ));
    }
    let mut request = state
        .http
        .post(format!(
            "{}/internal/agent/memory/exchange/{tool}",
            state.control_url
        ))
        .body(body);
    for name in ["x-rx-principal", "x-rx-canon", "x-rx-sig"] {
        let value = headers
            .get(name)
            .ok_or(AgentError(StatusCode::UNAUTHORIZED, "缺少签名请求头"))?;
        request = request.header(name, value);
    }

    let unavailable = || {
        AgentError(
            StatusCode::SERVICE_UNAVAILABLE,
            "Control 签名授权服务不可用",
        )
    };
    let response = request.send().await.map_err(|_| unavailable())?;
    match response.status() {
        StatusCode::OK => {
            let delegation = response
                .json::<Delegation>()
                .await
                .map_err(|_| unavailable())?;
            if !delegation.token.starts_with("agent-memory.") {
                return Err(unavailable());
            }
            Ok(delegation.token)
        }
        StatusCode::UNAUTHORIZED => Err(AgentError(
            StatusCode::UNAUTHORIZED,
            "签名无效、已过期或已使用",
        )),
        StatusCode::FORBIDDEN => Err(AgentError(StatusCode::FORBIDDEN, "签名者没有写权限")),
        _ => Err(unavailable()),
    }
}

macro_rules! memory_agents {
    ($($tool:ident, $operation:ident, $input:ident, $path:literal, $summary:literal, $access:literal);+ $(;)?) => {
        $(
            #[utoipa::path(
                post, path = $path, summary = $summary, request_body = $input,
                responses(
                    (status = 200, description = "记忆能力执行结果", body = ToolResult),
                    (status = 400, description = "参数无效"),
                    (status = 401, description = "签名无效、已过期或已使用"),
                    (status = 403, description = "签名者没有写权限"),
                    (status = 503, description = "Control 签名授权服务不可用"),
                ),
                security(("RxPrincipal" = [], "RxCanonical" = [], "RxSignature" = []))
            )]
            async fn $tool(
                State(state): State<AgentState>,
                uri: Uri,
                headers: HeaderMap,
                body: Bytes,
            ) -> Result<Json<ToolResult>, AgentError> {
                let token = authorize(&state, &uri, &headers, body.clone(), stringify!($tool)).await?;
                let input: $input = serde_json::from_slice(&body)
                    .map_err(|_| AgentError(StatusCode::BAD_REQUEST, "JSON 参数无效"))?;
                let server = MemoryServer::new(state.backend.clone().with_delegation(Some(token)));
                Ok(Json(ToolResult { result: server.$operation(input).await }))
            }
        )+

        fn capabilities() -> OpenApiRouter<AgentState> {
            OpenApiRouter::new()$(.routes(routes!($tool)))+
        }

        fn describe_access(api: &mut utoipa::openapi::OpenApi) {
            $(
                if let Some(operation) = api.paths.paths.get_mut($path).and_then(|item| item.post.as_mut()) {
                    operation.extensions.get_or_insert_with(Default::default)
                        .insert("x-ranxin-access".into(), json!($access));
                }
            )+
        }
    };
}

memory_agents! {
    remember_user_fact, _remember_user_fact, RememberUserFactInput, "/api/agent/remember_user_fact", "记录用户事实", "write";
    store_project_knowledge, _store_project_knowledge, StoreProjectKnowledgeInput, "/api/agent/store_project_knowledge", "保存项目知识", "write";
    search_user_memory, _search_user_memory, SearchUserMemoryInput, "/api/agent/search_user_memory", "搜索用户记忆", "read";
    search_project_knowledge, _search_project_knowledge, SearchProjectKnowledgeInput, "/api/agent/search_project_knowledge", "搜索项目知识", "read";
    load_design_philosophy, _load_design_philosophy, LoadDesignPhilosophyInput, "/api/agent/load_design_philosophy", "加载设计理念", "read";
    remember_design_philosophy, _remember_design_philosophy, RememberDesignPhilosophyInput, "/api/agent/remember_design_philosophy", "保存设计理念", "write";
    record_architecture_decision, _record_architecture_decision, RecordArchitectureDecisionInput, "/api/agent/record_architecture_decision", "记录架构决策", "write";
    search_architecture_decision, _search_architecture_decision, SearchArchitectureDecisionInput, "/api/agent/search_architecture_decision", "搜索架构决策", "read";
    remember_episodic, _remember_episodic, RememberEpisodicInput, "/api/agent/remember_episodic", "记录短期上下文", "write";
    list_memories, _list_memories, ListMemoriesInput, "/api/agent/list_memories", "列出记忆或项目文档", "read";
    delete_memories, _delete_memories, DeleteMemoriesInput, "/api/agent/delete_memories", "删除指定记忆或项目文档", "write";
    feedback_memory, _feedback_memory, FeedbackMemoryInput, "/api/agent/feedback_memory", "反馈记忆可信度", "write";
}

pub fn router(control_url: &str, backend_url: &str) -> Result<Router, reqwest::Error> {
    let (router, mut api) = capabilities().split_for_parts();
    describe_access(&mut api);
    api.info.title = "Ranxin 记忆 Agent API".into();
    api.info.version = env!("CARGO_PKG_VERSION").into();
    api.servers = Some(vec![Server::new("https://memory.ranxin.cc")]);
    let components = api.components.get_or_insert_with(Default::default);
    for (name, header, description) in [
        ("RxPrincipal", "x-rx-principal", "Control 签名者名称"),
        (
            "RxCanonical",
            "x-rx-canon",
            "Base64 编码的 v1|POST|<路径>|<正文 SHA-256>|<Unix 秒>|<nonce>",
        ),
        (
            "RxSignature",
            "x-rx-sig",
            "Base64 编码的 ssh-keygen -Y sign -n ranxin-agent-memory 签名",
        ),
    ] {
        components.add_security_scheme(
            name,
            SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
                header,
                description,
            ))),
        );
    }
    let api = Arc::new(api);
    Ok(router
        .route(
            "/api/agent/openapi.json",
            get(move || {
                let api = api.clone();
                async move { ([(header::CACHE_CONTROL, "no-store")], Json(api)) }
            }),
        )
        .layer(DefaultBodyLimit::max(8 * 1024 * 1024))
        .with_state(AgentState {
            control_url: control_url.trim_end_matches('/').to_owned(),
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(8))
                .redirect(reqwest::redirect::Policy::none())
                .build()?,
            backend: BackendClient::new(backend_url.to_owned(), String::new()),
        }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::Body, http::Request};
    use tower::ServiceExt;

    #[tokio::test]
    async fn public_schema_matches_routes_and_missing_signature_is_rejected() {
        let app = router("http://127.0.0.1:9", "http://127.0.0.1:9").unwrap();
        let schema = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/agent/openapi.json")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(schema.status(), StatusCode::OK);
        assert_eq!(schema.headers()[header::CACHE_CONTROL], "no-store");
        let body = axum::body::to_bytes(schema.into_body(), 128 * 1024)
            .await
            .unwrap();
        let spec: serde_json::Value = serde_json::from_slice(&body).unwrap();
        let paths = spec["paths"].as_object().unwrap();
        assert_eq!(paths.len(), 12);
        for (path, operation) in paths {
            assert_eq!(
                operation["post"]["operationId"].as_str(),
                path.rsplit('/').next()
            );
            assert_eq!(
                operation["post"]["security"][0].as_object().unwrap().len(),
                3
            );
            let response = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri(path.as_str())
                        .body(Body::from("{}"))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
        }
    }

    #[tokio::test]
    async fn signed_request_only_reaches_backend_with_control_delegation() {
        use axum::{extract::Query, routing::post};
        use std::collections::HashMap;

        let mock = Router::new()
            .route(
                "/internal/agent/memory/exchange/list_memories",
                post(|headers: HeaderMap, body: Bytes| async move {
                    assert_eq!(headers["x-rx-principal"], "fixture");
                    assert_eq!(headers["x-rx-canon"], "canonical");
                    assert_eq!(body.as_ref(), b"{}");
                    if headers["x-rx-sig"] == "denied" {
                        return StatusCode::FORBIDDEN.into_response();
                    }
                    Json(json!({"token": "agent-memory.fixture"})).into_response()
                }),
            )
            .route(
                "/api/memories",
                get(
                    |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| async move {
                        assert_eq!(headers["x-mcp-delegation"], "agent-memory.fixture");
                        assert!(!headers.contains_key("x-api-key"));
                        assert_eq!(query["project_name"], "default");
                        Json(json!({"list": []}))
                    },
                ),
            );

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        let mock_task = tokio::spawn(async move { axum::serve(listener, mock).await.unwrap() });
        let app = router(&url, &url).unwrap();
        let request = |signature: &str| {
            Request::builder()
                .method("POST")
                .uri("/api/agent/list_memories")
                .header("x-rx-principal", "fixture")
                .header("x-rx-canon", "canonical")
                .header("x-rx-sig", signature)
                .body(Body::from("{}"))
                .unwrap()
        };

        assert_eq!(
            app.clone()
                .oneshot(request("denied"))
                .await
                .unwrap()
                .status(),
            StatusCode::FORBIDDEN
        );
        let response = app.oneshot(request("signed")).await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        let body = axum::body::to_bytes(response.into_body(), 8192)
            .await
            .unwrap();
        let output: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(output["result"].as_str(), Some("暂无存储的记忆。"));
        mock_task.abort();
    }
}
