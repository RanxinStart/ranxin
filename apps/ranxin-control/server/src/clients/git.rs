use std::process::Stdio;

use crate::error::{AppError, AppResult};

/// Git 客户端封装
///
/// 操作路径为 monorepo 根目录（PROJECTS_ROOT，即 ../.. 挂载点）。
/// 因为整个系统是一个 Git 仓库，所以分支信息对所有子系统相同。
pub struct GitClient {
    repo_root: String,
}

impl GitClient {
    pub fn new() -> Self {
        let repo_root = std::env::var("PROJECTS_ROOT").unwrap_or_else(|_| "/projects".to_string());
        Self { repo_root }
    }

    /// 当前分支名
    pub async fn current_branch(&self) -> AppResult<String> {
        self.run_git(&["rev-parse", "--abbrev-ref", "HEAD"]).await
    }

    /// 当前短 commit hash
    pub async fn latest_commit(&self) -> AppResult<String> {
        self.run_git(&["rev-parse", "--short", "HEAD"]).await
    }

    /// 远程 URL
    pub async fn remote_url(&self) -> AppResult<Option<String>> {
        match self.run_git(&["remote", "get-url", "origin"]).await {
            Ok(url) => Ok(Some(url)),
            Err(_) => Ok(None),
        }
    }

    /// 是否有未提交改动
    pub async fn is_dirty(&self) -> AppResult<bool> {
        let out = self.run_git(&["status", "--porcelain"]).await?;
        Ok(!out.trim().is_empty())
    }

    /// 本地 HEAD 落后远程分支的提交数（依赖已 fetch 的远程跟踪分支）
    pub async fn behind_count(&self) -> AppResult<Option<i64>> {
        let branch = match self.current_branch().await {
            Ok(b) => b,
            Err(_) => return Ok(None),
        };
        let upstream = format!("origin/{}", branch);
        match self.run_git(&["rev-list", "--count", &format!("HEAD..{}", upstream)]).await {
            Ok(out) => Ok(out.trim().parse().ok()),
            Err(_) => Ok(None),
        }
    }

    /// 拉取远程分支最新引用（不合并）
    pub async fn fetch_origin(&self) -> AppResult<()> {
        self.run_git(&["fetch", "origin"]).await.map(|_| ())
    }

    /// 拉取最新代码（fast-forward only）
    pub async fn pull(&self) -> AppResult<String> {
        let branch = self.current_branch().await?;
        self.run_git(&["pull", "origin", &branch, "--ff-only"]).await
    }

    async fn run_git(&self, args: &[&str]) -> AppResult<String> {
        let output = async_process::Command::new("git")
            .args(args)
            .current_dir(&self.repo_root)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .await
            .map_err(|e| AppError::Internal(format!("执行 git {:?} 失败: {}", args, e)))?;

        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);

        if output.status.success() {
            Ok(stdout.trim().to_string())
        } else {
            let mut msg = format!("git {:?} 退出码 {}:\n", args, output.status.code().unwrap_or(-1));
            if !stdout.trim().is_empty() {
                msg.push_str(&format!("stdout:\n{}\n", stdout));
            }
            if !stderr.trim().is_empty() {
                msg.push_str(&format!("stderr:\n{}", stderr));
            }
            Err(AppError::Internal(msg))
        }
    }
}
