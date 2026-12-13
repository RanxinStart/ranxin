use crate::{clients::mcp as peer, state::Runtime};
use axum::http::StatusCode;
use serde_json::{json, Value};
use std::time::{Duration, Instant};
impl Runtime {
    pub(crate) async fn control(&self, path: &str, body: Value) -> Result<Value, StatusCode> {
        let key = tokio::fs::read_to_string(&self.key_file)
            .await
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        let response = self
            .client
            .post(format!("{}{}", self.control, path))
            .header("x-runtime-key", key.trim())
            .json(&body)
            .send()
            .await
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        let status = response.status();
        if !status.is_success() {
            return Err(StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::BAD_GATEWAY));
        }
        response.json().await.map_err(|_| StatusCode::BAD_GATEWAY)
    }
    pub(crate) async fn finish(
        &self,
        plan: &Value,
        status: &str,
        start: Instant,
        code: Option<&str>,
    ) {
        let _=self.control(&format!("/internal/mcp/calls/{}/complete",plan["call_id"].as_str().unwrap_or("")),json!({"token":plan["completion"],"status":status,"duration_ms":start.elapsed().as_millis() as u64,"error_code":code})).await;
    }
}
pub(crate) async fn worker(s: Runtime) {
    loop {
        let job = s.control("/internal/mcp/jobs/claim", json!({})).await;
        match job {
            Ok(job) if job["data"].is_object() => {
                let j = &job["data"];
                if let Ok(remote) = serde_json::from_value(j["plan"].clone()) {
                    let mut p = peer::Peer::new(s.client.clone(), remote);
                    let result = tokio::time::timeout(Duration::from_secs(45), async {
                        p.open().await?;
                        p.catalog().await
                    })
                    .await
                    .map_err(|_| "sync_timeout".to_owned())
                    .and_then(|r| r);
                    p.close().await;
                    let (tools, error) = match result {
                        Ok(v) => (v, None),
                        Err(_) => (vec![], Some("remote_sync_failed")),
                    };
                    let _=s.control(&format!("/internal/mcp/jobs/{}/snapshot",j["id"].as_str().unwrap_or("")),json!({"lease":j["lease"],"tools":tools,"error_code":error,"protocol_version":p.version})).await;
                }
            }
            _ => tokio::time::sleep(Duration::from_secs(2)).await,
        }
    }
}
