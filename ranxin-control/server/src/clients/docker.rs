use std::process::Stdio;

use bollard::{container::InspectContainerOptions, Docker};

use crate::error::{AppError, AppResult};

/// Docker / docker-compose 客户端封装
///
/// 通过挂载的 Docker socket 与主机 Docker daemon 通信。
/// 生命周期控制使用 docker compose CLI（容器内已安装 docker-ce-cli + compose plugin）。
/// 健康检查使用 bollard 直接查询容器状态。
pub struct DockerClient {
    docker: Docker,
}

impl DockerClient {
    pub fn new() -> AppResult<Self> {
        let docker = Docker::connect_with_socket_defaults()
            .map_err(|e| AppError::Docker(format!("连接 Docker daemon 失败: {}", e)))?;
        Ok(Self { docker })
    }

    /// 将用户填写的 compose 文件路径解析为容器内绝对路径
    fn resolve_compose_path(path: &str) -> String {
        if std::path::Path::new(path).is_absolute() {
            path.to_string()
        } else {
            let root = std::env::var("PROJECTS_ROOT").unwrap_or_else(|_| "/projects".to_string());
            format!("{}/{}", root.trim_end_matches('/'), path.trim_start_matches('/'))
        }
    }

    /// 在指定 compose 文件目录启动服务
    pub async fn start_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(&Self::resolve_compose_path(compose_file_path), &["up", "-d"]).await
    }

    /// 停止指定 compose 文件的服务
    pub async fn stop_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(&Self::resolve_compose_path(compose_file_path), &["down"]).await
    }

    /// 重新部署指定 compose 文件的服务
    ///
    /// 使用 `up -d --force-recreate` 而非 `restart`：
    /// `restart` 只会用旧镜像重启旧容器，无法应用刚 build 出来的新镜像。
    pub async fn restart_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(&Self::resolve_compose_path(compose_file_path), &["up", "-d", "--force-recreate"]).await
    }

    /// 构建指定 compose 文件的服务镜像
    ///
    /// 仅生成镜像，不会替换运行中的旧容器，新镜像不会生效。
    pub async fn build_compose(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(&Self::resolve_compose_path(compose_file_path), &["build"]).await
    }

    /// 构建镜像并重建容器，等价于 run.sh 单服务流程 `down && up -d --build`
    ///
    /// 单命令 `up -d --build --force-recreate` 一步完成：构建新镜像 + 销毁旧容器 + 用新镜像重建。
    pub async fn build_and_deploy(&self, compose_file_path: &str) -> AppResult<String> {
        run_compose(
            &Self::resolve_compose_path(compose_file_path),
            &["up", "-d", "--build", "--force-recreate"],
        )
        .await
    }

    /// 获取指定容器健康状态摘要
    pub async fn inspect_container(&self, name: &str) -> AppResult<ContainerHealth> {
        match self.inspect_container_outcome(name).await? {
            ContainerInspect::Found(health) => Ok(health),
            ContainerInspect::NotFound => Err(AppError::Docker(format!(
                "容器 {} 不存在",
                name
            ))),
        }
    }

    pub async fn inspect_container_outcome(&self, name: &str) -> AppResult<ContainerInspect> {
        match self
            .docker
            .inspect_container(name, Some(InspectContainerOptions { size: false }))
            .await
        {
            Ok(info) => {
                let running = info
                    .state
                    .as_ref()
                    .and_then(|s| s.running)
                    .unwrap_or(false);

                let health = info
                    .state
                    .as_ref()
                    .and_then(|s| s.health.as_ref())
                    .and_then(|h| h.status.as_ref())
                    .map(|s| format!("{:?}", s).to_lowercase());

                Ok(ContainerInspect::Found(ContainerHealth {
                    running,
                    health_status: health,
                }))
            }
            Err(bollard::errors::Error::DockerResponseServerError {
                status_code: 404,
                ..
            }) => Ok(ContainerInspect::NotFound),
            Err(e) => Err(AppError::Docker(format!("查询容器 {} 失败: {}", name, e))),
        }
    }
}

#[derive(Debug, Clone)]
pub enum ContainerInspect {
    Found(ContainerHealth),
    NotFound,
}

#[derive(Debug, Clone)]
pub struct ContainerHealth {
    pub running: bool,
    pub health_status: Option<String>,
}

/// 执行 docker compose 命令，返回 stdout + stderr 便于排障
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

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    let mut result = String::new();
    if !stdout.trim().is_empty() {
        result.push_str(&format!("stdout:\n{}\n", stdout));
    }
    if !stderr.trim().is_empty() {
        result.push_str(&format!("stderr:\n{}", stderr));
    }

    if output.status.success() {
        Ok(result.trim().to_string())
    } else {
        Err(AppError::Docker(format!(
            "docker compose 退出码 {}:\n{}",
            output.status.code().unwrap_or(-1),
            result.trim()
        )))
    }
}
