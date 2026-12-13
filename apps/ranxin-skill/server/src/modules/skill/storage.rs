use crate::{
    error::{Error, Result},
    state::AppState,
};
use ranxin_skill::package::{sha256, MAX_PACKAGE};
use reqwest::Response;
use serde::Deserialize;
use uuid::Uuid;

#[derive(Deserialize)]
pub struct Stored {
    pub id: Uuid,
    pub sha256: String,
}

fn file_url(state: &AppState) -> String {
    format!(
        "{}/internal/files/skill",
        state.config.control_url.trim_end_matches('/')
    )
}

pub async fn store(state: &AppState, package: Vec<u8>, digest: &str) -> Result<Stored> {
    let mut response = state
        .http
        .post(file_url(state))
        .bearer_auth(&state.config.file_token)
        .body(package)
        .send()
        .await
        .map_err(|_| Error::unavailable("文件中心不可用"))?;
    response = response
        .error_for_status()
        .map_err(|_| Error::unavailable("文件中心拒绝存储"))?;
    let data = read_limited(response, 8192).await?;
    let stored: Stored =
        serde_json::from_slice(&data).map_err(|_| Error::unavailable("文件中心响应无效"))?;
    if stored.sha256 != digest {
        return Err(Error::unavailable("文件中心摘要不一致"));
    }
    Ok(stored)
}

pub async fn load(state: &AppState, id: Uuid, expected: &str) -> Result<Vec<u8>> {
    let response = state
        .http
        .get(format!("{}/{id}", file_url(state)))
        .bearer_auth(&state.config.file_token)
        .send()
        .await
        .and_then(Response::error_for_status)
        .map_err(|_| Error::unavailable("文件中心无法下载该版本"))?;
    let data = read_limited(response, MAX_PACKAGE).await?;
    if sha256(&data) != expected {
        return Err(Error::unavailable("技能包完整性检查失败"));
    }
    Ok(data)
}

pub async fn read_limited(mut response: Response, limit: usize) -> Result<Vec<u8>> {
    let mut data = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| Error::unavailable("上游响应中断"))?
    {
        if chunk.len() > limit - data.len() {
            return Err(Error::unavailable("上游响应超过大小限制"));
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}
