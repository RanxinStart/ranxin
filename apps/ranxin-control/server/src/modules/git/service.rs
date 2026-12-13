use crate::{clients::git::GitClient, error::AppResult};

use super::model::{PullResult, RepoStatus};

/// 隐藏 HTTPS 远程 URL 中的凭据，避免 API 泄露 token
fn sanitize_remote_url(url: &str) -> String {
    if let Some(scheme_end) = url.find("://") {
        let after_scheme = &url[scheme_end + 3..];
        if let Some(at_idx) = after_scheme.find('@') {
            return format!("{}://{}", &url[..scheme_end], &after_scheme[at_idx + 1..]);
        }
    }
    url.to_string()
}

async fn repo_status_inner() -> AppResult<RepoStatus> {
    let client = GitClient::new();
    // 刷新状态时先 fetch，确保 behind 计数基于远程最新引用
    let _ = client.fetch_origin().await;
    Ok(RepoStatus {
        branch: client.current_branch().await?,
        commit: client.latest_commit().await?,
        remote_url: client.remote_url().await?.map(|u| sanitize_remote_url(&u)),
        dirty: client.is_dirty().await?,
        behind: client.behind_count().await?,
    })
}

/// 获取 monorepo 当前 Git 状态
pub async fn repo_status() -> AppResult<RepoStatus> {
    repo_status_inner().await
}

/// 拉取远程最新代码并返回拉取前后状态
pub async fn pull_repo() -> AppResult<PullResult> {
    let client = GitClient::new();
    let before = repo_status_inner().await?;
    let output = client.pull().await?;
    let after = repo_status_inner().await?;
    Ok(PullResult {
        before,
        after,
        output,
    })
}
