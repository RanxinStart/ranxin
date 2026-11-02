use reqwest::Client;
use serde_json::Value;
use std::time::Duration;

/// 后端 HTTP 客户端，代理所有对 server:80 的调用。
///
/// 持有 `api_key` 字段（来自环境变量 `MCP_API_KEY`），所有请求自动附带 `X-API-Key` 头。
/// 之所以不用 task_local：rmcp 的 StreamableHttpService 在执行工具时会 spawn 新 task，
/// axum middleware 注入的 task_local 在新 task 中访问不到，导致写操作取不到 key → 401。
#[derive(Clone)]
pub struct BackendClient {
    client: Client,
    pub base_url: String,
    api_key: String,
    delegation: Option<String>,
}

impl BackendClient {
    pub fn new(base_url: String, api_key: String) -> Self {
        let client = Client::builder()
            .timeout(Duration::from_secs(30))
            .build()
            .expect("failed to build reqwest client");
        Self {
            client,
            base_url,
            api_key,
            delegation: None,
        }
    }

    pub fn with_delegation(mut self, token: Option<String>) -> Self {self.delegation=token;self}

    async fn request(
        &self,
        method: &str,
        path: &str,
        body: Option<Value>,
        query: Option<&[(String, String)]>,
    ) -> Result<Value, String> {
        let url = format!("{}{}", self.base_url, path);

        let mut builder = match method {
            "GET" => self.client.get(&url),
            "POST" => self.client.post(&url),
            "PUT" => self.client.put(&url),
            "DELETE" => self.client.delete(&url),
            m => return Err(format!("unknown method: {}", m)),
        };

        if let Some(token)=&self.delegation { builder=builder.header("X-MCP-Delegation",token); }
        if !self.api_key.is_empty() {
            builder = builder.header("X-API-Key", &self.api_key);
        }
        if let Some(q) = query {
            builder = builder.query(q);
        }
        if let Some(b) = body {
            builder = builder.json(&b);
        }

        let resp = builder.send().await.map_err(|e| format!("请求失败: {}", e))?;
        let status = resp.status();
        let json: Value = resp.json().await.map_err(|e| format!("JSON 解析错误: {}", e))?;

        if status.is_success() {
            Ok(json)
        } else {
            // 服务端错误体为 {"error": ...}（actix AppError），兼容 FastAPI 风格的 {"detail": ...}
            let detail = json["detail"]
                .as_str()
                .or_else(|| json["error"].as_str())
                .unwrap_or("")
                .to_string();
            Err(format!("服务端错误: {} {}", status.as_u16(), detail).trim().to_string())
        }
    }

    pub async fn get(&self, path: &str, query: Vec<(String, String)>) -> Result<Value, String> {
        self.request("GET", path, None, Some(&query)).await
    }

    pub async fn post(&self, path: &str, body: Value) -> Result<Value, String> {
        self.request("POST", path, Some(body), None).await
    }

    pub async fn put(&self, path: &str, body: Value) -> Result<Value, String> {
        self.request("PUT", path, Some(body), None).await
    }

    pub async fn delete(&self, path: &str, query: Vec<(String, String)>) -> Result<Value, String> {
        self.request("DELETE", path, None, Some(&query)).await
    }
}
