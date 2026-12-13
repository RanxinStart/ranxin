use std::process::Stdio;

use crate::error::{AppError, AppResult};

/// Nginx Gateway 客户端封装
///
/// 通过 docker exec 在 Gateway 容器内执行 nginx -t 与 nginx -s reload。
pub struct NginxClient {
    container_name: String,
}

impl NginxClient {
    pub fn new(container_name: String) -> Self {
        Self { container_name }
    }

    /// 校验 Nginx 配置语法
    pub async fn test_config(&self) -> AppResult<()> {
        let output = async_process::Command::new("docker")
            .args(["exec", &self.container_name, "nginx", "-t"])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .await
            .map_err(|e| AppError::Nginx(format!("执行 nginx -t 失败: {}", e)))?;

        if output.status.success() {
            Ok(())
        } else {
            Err(AppError::Nginx(format!(
                "nginx -t 校验失败 (exit {}): {}",
                output.status.code().unwrap_or(-1),
                String::from_utf8_lossy(&output.stderr)
            )))
        }
    }

    /// 重载 Nginx 配置
    pub async fn reload(&self) -> AppResult<()> {
        let output = async_process::Command::new("docker")
            .args(["exec", &self.container_name, "nginx", "-s", "reload"])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .output()
            .await
            .map_err(|e| AppError::Nginx(format!("执行 nginx -s reload 失败: {}", e)))?;

        if output.status.success() {
            Ok(())
        } else {
            Err(AppError::Nginx(format!(
                "nginx reload 失败 (exit {}): {}",
                output.status.code().unwrap_or(-1),
                String::from_utf8_lossy(&output.stderr)
            )))
        }
    }
}
