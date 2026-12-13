use std::{
    collections::BTreeSet,
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    extract::{Extension, State},
    routing::get,
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{json, Value};
use tokio::sync::Mutex;

use crate::{
    error::{AppError, AppResult},
    modules::auth::model::AuthUser,
    state::AppState,
};

const SPEC: &str = "/api/agent/openapi.json";
const TTL: Duration = Duration::from_secs(30);
const MIN_REFRESH: Duration = Duration::from_secs(3);
const MAX_SPEC: usize = 512 * 1024;

#[derive(Clone, Copy)]
struct Service {
    id: &'static str,
    name: &'static str,
    origin: &'static str,
    entry: &'static str,
    namespace: &'static str,
}

const SERVICES: [Service; 3] = [
    Service {
        id: "skill",
        name: "技能库",
        origin: "https://skill.ranxin.cc",
        entry: "http://skill-entry:80",
        namespace: "ranxin-skill",
    },
    Service {
        id: "blog",
        name: "博客",
        origin: "https://blog.ranxin.cc",
        entry: "http://ranxinview-entry:80",
        namespace: "ranxin-view",
    },
    Service {
        id: "memory",
        name: "记忆服务",
        origin: "https://memory.ranxin.cc",
        entry: "http://memory-entry:80",
        namespace: "ranxin-agent-memory",
    },
];

#[derive(Clone, Serialize)]
struct Operation {
    id: String,
    path: String,
    summary: String,
    description: String,
    access: &'static str,
    request_body: Value,
    parameters: Value,
    responses: Value,
}

#[derive(Clone, Serialize)]
struct ServiceStatus {
    id: &'static str,
    name: &'static str,
    openapi_url: String,
    namespace: &'static str,
    checked_at: DateTime<Utc>,
    synced_at: Option<DateTime<Utc>>,
    error: Option<&'static str>,
    version: Option<String>,
    operations: Vec<Operation>,
    schemas: Value,
}

#[derive(Clone)]
pub struct Catalog {
    http: reqwest::Client,
    cache: Arc<Mutex<Option<(Instant, Vec<ServiceStatus>)>>>,
}

impl Default for Catalog {
    fn default() -> Self {
        Self {
            http: reqwest::Client::builder()
                .timeout(Duration::from_secs(5))
                .redirect(reqwest::redirect::Policy::none())
                .no_proxy()
                .build()
                .expect("HTTP Agent catalog client"),
            cache: Arc::default(),
        }
    }
}

impl Catalog {
    async fn load(&self, force: bool) -> Vec<ServiceStatus> {
        let mut cache = self.cache.lock().await;
        if let Some((checked, status)) = &*cache {
            let interval = if force { MIN_REFRESH } else { TTL };
            if checked.elapsed() < interval {
                return status.clone();
            }
        }
        let previous = cache
            .as_ref()
            .map(|(_, status)| status.as_slice())
            .unwrap_or_default();
        let (skill, blog, memory) = tokio::join!(
            poll(&self.http, SERVICES[0], previous.first()),
            poll(&self.http, SERVICES[1], previous.get(1)),
            poll(&self.http, SERVICES[2], previous.get(2)),
        );
        let status = vec![skill, blog, memory];
        *cache = Some((Instant::now(), status.clone()));
        status
    }
}

async fn poll(
    http: &reqwest::Client,
    service: Service,
    previous: Option<&ServiceStatus>,
) -> ServiceStatus {
    let mut status = previous.cloned().unwrap_or_else(|| ServiceStatus {
        id: service.id,
        name: service.name,
        openapi_url: format!("{}{SPEC}", service.origin),
        namespace: service.namespace,
        checked_at: Utc::now(),
        synced_at: None,
        error: None,
        version: None,
        operations: Vec::new(),
        schemas: Value::Null,
    });
    let result = async {
        let mut response = http
            .get(format!("{}{SPEC}", service.entry))
            .send()
            .await
            .map_err(|_| "项目入口不可达")?;
        if !response.status().is_success() {
            return Err("OpenAPI 返回异常状态");
        }
        let mut body = Vec::new();
        while let Some(chunk) = response.chunk().await.map_err(|_| "OpenAPI 响应读取失败")? {
            if body.len() + chunk.len() > MAX_SPEC {
                return Err("OpenAPI 超过目录大小限制");
            }
            body.extend_from_slice(&chunk);
        }
        let spec: Value = serde_json::from_slice(&body).map_err(|_| "OpenAPI JSON 无效")?;
        let operations = parse_operations(&spec, service.id)?;
        Ok((spec, operations))
    }
    .await;
    status.checked_at = Utc::now();
    match result {
        Ok((spec, operations)) => {
            status.synced_at = Some(status.checked_at);
            status.version = spec["info"]["version"].as_str().map(str::to_owned);
            status.operations = operations;
            status.schemas = spec["components"]["schemas"].clone();
            status.error = None;
        }
        Err(error) => status.error = Some(error),
    }
    status
}

fn parse_operations(spec: &Value, service_id: &str) -> Result<Vec<Operation>, &'static str> {
    let invalid = "OpenAPI 能力目录无效";
    if !spec["openapi"]
        .as_str()
        .is_some_and(|version| version.starts_with("3.1."))
    {
        return Err(invalid);
    }
    let paths = spec["paths"].as_object().ok_or(invalid)?;
    let mut ids = BTreeSet::new();
    let mut operations = Vec::new();
    for (path, item) in paths {
        let Some(post) = item.get("post") else {
            continue;
        };
        let id = post["operationId"].as_str().ok_or(invalid)?;
        if path.strip_prefix("/api/agent/") != Some(id)
            || id.is_empty()
            || !id
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
            || !ids.insert(id)
        {
            return Err(invalid);
        }
        let access = match post["x-ranxin-access"].as_str() {
            Some("read") => "read",
            Some("write") => "write",
            _ if service_id == "memory" => "unknown",
            _ if post["responses"]["403"]["description"].as_str() == Some("签名者没有写权限") => {
                "write"
            }
            _ if post["responses"].get("403").is_none() => "read",
            _ => "unknown",
        };
        operations.push(Operation {
            id: id.to_owned(),
            path: path.to_owned(),
            summary: post["summary"].as_str().unwrap_or(id).to_owned(),
            description: post["description"].as_str().unwrap_or_default().to_owned(),
            access,
            request_body: post["requestBody"].clone(),
            parameters: post["parameters"].clone(),
            responses: post["responses"].clone(),
        });
    }
    if operations.is_empty() {
        return Err(invalid);
    }
    Ok(operations)
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/catalog", get(catalog).post(refresh))
        .route("/signer-audit", get(signer_audit))
}

async fn catalog(State(state): State<AppState>) -> Json<Value> {
    Json(json!({"success":true,"data":state.http_agent_catalog.load(false).await}))
}

fn require_admin(user: &AuthUser) -> AppResult<()> {
    if user.role == "super_admin" {
        return Ok(());
    }
    Err(AppError::Forbidden("需要超级管理员权限".into()))
}

async fn refresh(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
) -> AppResult<Json<Value>> {
    require_admin(&user)?;
    Ok(Json(
        json!({"success":true,"data":state.http_agent_catalog.load(true).await}),
    ))
}

async fn signer_audit(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
) -> AppResult<Json<Value>> {
    require_admin(&user)?;
    let logs = sqlx::query_as::<_, crate::modules::audit::model::AuditLog>(
        "SELECT * FROM audit_logs WHERE target_type = 'signer' ORDER BY created_at DESC, id DESC LIMIT 100",
    ).fetch_all(&state.pool).await?;
    Ok(Json(json!({"success":true,"data":logs})))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn collects_only_declared_operations_and_rejects_mismatched_ids() {
        let mut spec = json!({"openapi":"3.1.0","paths":{"/api/agent/list":{
            "post":{"operationId":"list","x-ranxin-access":"read","responses":{"403":{}}}
        }}});
        assert_eq!(parse_operations(&spec, "memory").unwrap()[0].access, "read");
        spec["paths"]["/api/agent/list"]["post"]["operationId"] = json!("delete");
        assert!(parse_operations(&spec, "memory").is_err());
    }
}
