use crate::{clients::git::GitClient, error::AppResult};

use super::model::{PullResult, RepoStatus};

async fn repo_status_inner() -> AppResult<RepoStatus> {
    let client = GitClient::new();
    Ok(RepoStatus {
        branch: client.current_branch().await?,
        commit: client.latest_commit().await?,
        remote_url: client.remote_url().await?,
        dirty: client.is_dirty().await?,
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
