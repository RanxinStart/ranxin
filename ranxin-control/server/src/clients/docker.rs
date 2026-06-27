use std::process::Stdio;

use crate::error::{AppError, AppResult};

/// Docker / docker-compose 客户端封装
///
/// 当前实现通过执行本地 docker compose 命令控制容器生命周期。
/// 生产环境建议替换为独立 Lifecycle Agent 或受限 Docker API 调用。
pub struct DockerClient;

impl DockerClient {
    pub fn new() -> Self {
        Self
    }

    /// 在指定 compose 文件目录启动服务
    pub async fn start_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(compose_file_path, &["up", "-d"]).await
    }

    /// 停止指定 compose 文件的服务
    pub async fn stop_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(compose_file_path, &["down"]).await
    }

    /// 重启指定 compose 文件的服务
    pub async fn restart_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(compose_file_path, &["restart"]).await
    }
}

/// 执行 docker compose 命令
async fn run_compose(compose_file_path: &str, args: &[&str]) -> AppResult<String> {
    let output = async_process::Command::new("docker")
        .arg("compose")
        .arg("-f")
        .arg(compose_file_path)
        .args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await
        .map_err(|e| AppError::Docker(format!("执行 docker compose 失败: {}", e)))?;

    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(AppError::Docker(format!(
            "docker compose 退出码 {}: {}",
            output.status.code().unwrap_or(-1),
            String::from_utf8_lossy(&output.stderr)
        )))
    }
}
