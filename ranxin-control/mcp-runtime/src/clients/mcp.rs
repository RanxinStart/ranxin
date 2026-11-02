//! Bounded downstream MCP transport. Credentials are opaque, single-purpose delegations.
use crate::modules::mcp::model::Remote;
use futures_util::StreamExt;
use serde_json::{json, Value};
use std::{collections::HashSet, time::Duration};
pub struct Peer {
    pub client: reqwest::Client,
    pub remote: Remote,
    pub session: Option<String>,
    pub version: String,
}
impl Peer {
    pub fn new(client: reqwest::Client, remote: Remote) -> Self {
        Self {
            client,
            remote,
            session: None,
            version: "2025-03-26".into(),
        }
    }
    async fn send(&mut self, rpc: Value) -> Result<Value, String> {
        let id = rpc.get("id").cloned();
        let mut req = self
            .client
            .post(&self.remote.endpoint)
            .header("host", &self.remote.host)
            .header("authorization", format!("Bearer {}", self.remote.token))
            .header("target", &self.remote.target)
            .header("accept", "application/json, text/event-stream")
            .header("mcp-protocol-version", &self.version)
            .header("mcp-method", rpc["method"].as_str().unwrap_or(""));
        if let Some(name) = rpc["params"]["name"].as_str() {
            req = req.header("mcp-name", name);
        }
        if let Some(s) = &self.session {
            req = req.header("mcp-session-id", s);
        }
        let response = req
            .json(&rpc)
            .send()
            .await
            .map_err(|_| "downstream_unavailable")?;
        if !response.status().is_success() {
            let status = response.status().as_u16();
            if status == 400 {
                let mut stream = response.bytes_stream();
                let mut bytes = Vec::new();
                while let Some(chunk) = stream.next().await {
                    let chunk = chunk.map_err(|_| "downstream_stream")?;
                    if bytes.len() + chunk.len() > 131072 {
                        break;
                    }
                    bytes.extend_from_slice(&chunk);
                }
                if let Ok(v) = serde_json::from_slice::<Value>(&bytes) {
                    if matches!(v["error"]["code"].as_i64(), Some(-32020 | -32022)) {
                        return Err("protocol_rejected".into());
                    }
                }
            }
            return Err(format!("http_{}", status));
        }
        if let Some(s) = response
            .headers()
            .get("mcp-session-id")
            .and_then(|v| v.to_str().ok())
        {
            if s.len() > 256 {
                return Err("invalid_session".into());
            }
            self.session = Some(s.into());
        }
        if response.status() == 202 {
            return Ok(Value::Null);
        }
        let sse = response
            .headers()
            .get("content-type")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .starts_with("text/event-stream");
        let mut stream = response.bytes_stream();
        let mut buffer = Vec::new();
        let mut total = 0;
        while let Some(chunk) = stream.next().await {
            let chunk = chunk.map_err(|_| "downstream_stream")?;
            total += chunk.len();
            if total > 8 * 1024 * 1024 {
                return Err("response_too_large".into());
            }
            buffer.extend_from_slice(&chunk);
            if sse {
                loop {
                    let split = buffer
                        .windows(2)
                        .position(|b| b == b"\n\n")
                        .map(|n| (n, 2))
                        .or_else(|| {
                            buffer
                                .windows(4)
                                .position(|b| b == b"\r\n\r\n")
                                .map(|n| (n, 4))
                        });
                    let Some((n, len)) = split else {
                        break;
                    };
                    let event = String::from_utf8_lossy(&buffer[..n]);
                    let data = event
                        .lines()
                        .filter_map(|l| l.strip_prefix("data:").map(str::trim_start))
                        .collect::<Vec<_>>()
                        .join("\n");
                    if let Ok(v) = serde_json::from_str::<Value>(&data) {
                        if id.is_some()
                            && v.get("id") == id.as_ref()
                            && (v.get("result").is_some() || v.get("error").is_some())
                        {
                            return Ok(v);
                        }
                    }
                    buffer.drain(..n + len);
                }
            }
        }
        if sse {
            return Err("missing_rpc_result".into());
        }
        let value: Value = serde_json::from_slice(&buffer).map_err(|_| "invalid_json")?;
        if id.is_some()
            && (value.get("id") != id.as_ref()
                || value["jsonrpc"] != "2.0"
                || (value.get("result").is_none() == value.get("error").is_none()))
        {
            return Err("invalid_rpc_result".into());
        }
        Ok(value)
    }
    pub async fn rpc(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let v=self.send(json!({"jsonrpc":"2.0","id":uuid::Uuid::new_v4().to_string(),"method":method,"params":params})).await?;
        if v.get("error").is_some() {
            return Err(format!(
                "rpc_{}",
                v["error"]["code"].as_i64().unwrap_or(-32603)
            ));
        }
        if method == "tools/call" && v["result"]["resultType"] == "input_required" {
            return Err("unsupported_interaction".into());
        }
        v.get("result").cloned().ok_or("missing_rpc_result".into())
    }
    pub async fn open(&mut self) -> Result<(), String> {
        // Modern peers discover without a session. Legacy peers explicitly initialize.
        self.version = "2026-07-28".into();
        match self.rpc("server/discover", json!({})).await {
            Ok(v) => {
                if v["protocolVersion"] == "2026-07-28" {
                    return Ok(());
                }
                return Err("unsupported_protocol".into());
            }
            Err(e)
                if matches!(
                    e.as_str(),
                    "http_400" | "http_404" | "http_405" | "rpc_-32601"
                ) => {}
            Err(e) => return Err(e),
        }
        self.version = "2025-03-26".into();
        let v=self.rpc("initialize",json!({"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"ranxin-runtime","version":"0.1.0"}})).await?;
        let version = v["protocolVersion"].as_str().unwrap_or("");
        if !matches!(
            version,
            "2024-11-05" | "2025-03-26" | "2025-06-18" | "2025-11-25"
        ) {
            return Err("unsupported_protocol".into());
        }
        self.version = version.into();
        self.send(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))
            .await?;
        Ok(())
    }
    pub async fn close(&self) {
        if let Some(s) = &self.session {
            let _ = self
                .client
                .delete(&self.remote.endpoint)
                .header("host", &self.remote.host)
                .header("authorization", format!("Bearer {}", self.remote.token))
                .header("target", &self.remote.target)
                .header("mcp-session-id", s)
                .header("mcp-protocol-version", &self.version)
                .timeout(Duration::from_secs(2))
                .send()
                .await;
        }
    }
    pub async fn catalog(&mut self) -> Result<Vec<Value>, String> {
        let mut tools = Vec::new();
        let mut total_bytes = 0;
        let mut cursor = Value::Null;
        let mut seen = HashSet::new();
        for _ in 0..50 {
            let result = self
                .rpc(
                    "tools/list",
                    if cursor.is_null() {
                        json!({})
                    } else {
                        json!({"cursor":cursor})
                    },
                )
                .await?;
            let page = result["tools"].as_array().ok_or("invalid_catalog")?;
            total_bytes += serde_json::to_vec(page)
                .map_err(|_| "invalid_catalog")?
                .len();
            if total_bytes > 6 * 1024 * 1024 {
                return Err("catalog_too_large".into());
            }
            for tool in page {
                if tool["inputSchema"]["type"] != "object"
                    || jsonschema::validator_for(&tool["inputSchema"]).is_err()
                {
                    return Err("invalid_schema".into());
                }
            }
            tools.extend(page.iter().cloned());
            if tools.len() > 2000 {
                return Err("catalog_too_large".into());
            }
            cursor = result.get("nextCursor").cloned().unwrap_or(Value::Null);
            if cursor.is_null() {
                return Ok(tools);
            }
            let c = cursor.as_str().ok_or("invalid_cursor")?;
            if !seen.insert(c.to_owned()) {
                return Err("repeated_cursor".into());
            }
        }
        Err("too_many_pages".into())
    }
}
