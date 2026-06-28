use serde::Serialize;

/// Git 仓库当前状态
#[derive(Debug, Clone, Serialize)]
pub struct RepoStatus {
    pub branch: String,
    pub commit: String,
    pub remote_url: Option<String>,
    pub dirty: bool,
}

/// 拉取结果
#[derive(Debug, Clone, Serialize)]
pub struct PullResult {
    pub before: RepoStatus,
    pub after: RepoStatus,
    pub output: String,
}
