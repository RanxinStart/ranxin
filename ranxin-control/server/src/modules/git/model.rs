use serde::Serialize;

/// Git 仓库当前状态
#[derive(Debug, Clone, Serialize)]
pub struct RepoStatus {
    pub branch: String,
    pub commit: String,
    pub remote_url: Option<String>,
    pub dirty: bool,
    /// 本地 HEAD 落后远程分支的提交数；None 表示未获取到上游信息
    pub behind: Option<i64>,
}

/// 拉取结果
#[derive(Debug, Clone, Serialize)]
pub struct PullResult {
    pub before: RepoStatus,
    pub after: RepoStatus,
    pub output: String,
}
