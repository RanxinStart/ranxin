use bollard::Docker;

use crate::{
    clients::docker::DockerClient,
    config::Config,
    error::{AppError, AppResult},
};

use super::model::{DiscoveredService, ImportRequest};

/// 解析 Gateway conf.d 目录下的所有 .conf 文件，返回 domain -> (entry_service, port, extra_domains)
fn parse_gateway_configs(config_dir: &str) -> AppResult<Vec<(String, String, i32, Vec<String>)>> {
    let mut result = Vec::new();
    let entries = std::fs::read_dir(config_dir)
        .map_err(|e| AppError::Io(std::io::Error::new(std::io::ErrorKind::Other, e)))?;

    for entry in entries {
        let entry = entry.map_err(AppError::Io)?;
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("conf") {
            continue;
        }
        let content = std::fs::read_to_string(&path).map_err(AppError::Io)?;
        if let Some(parsed) = parse_single_config(&content) {
            result.push(parsed);
        }
    }

    Ok(result)
}

/// 解析单个 nginx server 配置块
fn parse_single_config(content: &str) -> Option<(String, String, i32, Vec<String>)> {
    // 简单按行解析，提取 server_name、set $upstream_entry、listen
    let mut domain: Option<String> = None;
    let mut extra_domains: Vec<String> = Vec::new();
    let mut entry_service: Option<String> = None;
    let mut entry_port: i32 = 80;

    for line in content.lines() {
        let line = line.trim();
        if line.starts_with("server_name ") {
            let parts: Vec<&str> = line
                .trim_start_matches("server_name ")
                .trim_end_matches(';')
                .split_whitespace()
                .collect();
            if !parts.is_empty() {
                domain = Some(parts[0].to_string());
                extra_domains = parts[1..].iter().map(|s| s.to_string()).collect();
            }
        } else if line.starts_with("set $upstream_entry http://") {
            let url = line
                .trim_start_matches("set $upstream_entry http://")
                .trim_end_matches(';');
            if let Some((host, port_str)) = url.rsplit_once(':') {
                entry_service = Some(host.to_string());
                if let Ok(p) = port_str.parse::<i32>() {
                    entry_port = p;
                }
            } else {
                entry_service = Some(url.to_string());
            }
        }
    }

    domain
        .zip(entry_service)
        .map(|(d, s)| (d, s, entry_port, extra_domains))
}

/// 发现当前环境中所有 Entry 服务
pub async fn discover_services(config: &Config) -> AppResult<Vec<DiscoveredService>> {
    let gateway_dir = format!("{}/infra/nginx-gateway/conf.d", projects_root());
    let parsed = parse_gateway_configs(&gateway_dir)?;

    let docker = DockerClient::new()?;
    let mut services = Vec::new();

    for (domain, entry_service, entry_port, extra_domains) in parsed {
        let container = docker.inspect_container(&entry_service).await.ok();
        let (running, health_status, compose_file_path, container_name) = match container {
            Some(health) => {
                // 通过 bollard 重新取标签以获取 compose 文件路径
                match fetch_container_labels(&entry_service, config).await {
                    Ok((path, name)) => (health.running, health.health_status.clone(), path, Some(name)),
                    Err(_) => (health.running, health.health_status.clone(), guess_compose_path(&entry_service), Some(entry_service.clone())),
                }
            }
            None => (false, None, guess_compose_path(&entry_service), Some(entry_service.clone())),
        };

        services.push(DiscoveredService {
            entry_service: entry_service.clone(),
            domain,
            extra_domains,
            entry_port,
            compose_file_path,
            container_name,
            running,
            health_status,
        });
    }

    Ok(services)
}

/// 导入发现的服务到项目注册表
pub async fn import_services(
    pool: &sqlx::PgPool,
    config: &Config,
    req: ImportRequest,
) -> AppResult<Vec<crate::modules::project::model::Project>> {
    use crate::modules::project::{model::ProjectRequest, service as project_service};

    let discovered = discover_services(config).await?;
    let target: std::collections::HashSet<String> = req.services.iter().cloned().collect();

    let status = match req.status.as_str() {
        "online" => crate::modules::project::model::ProjectStatus::Online,
        _ => crate::modules::project::model::ProjectStatus::Registered,
    };

    let mut imported = Vec::new();
    for svc in discovered {
        if !target.is_empty() && !target.contains(&svc.entry_service) {
            continue;
        }

        // 使用 entry_service 作为项目标识，转换为合法 name（仅允许小写字母、数字、横线）
        let name = svc.entry_service.replace("-entry", "");
        let display_name = display_name_for(&name, &svc.domain);

        let project_req = ProjectRequest {
            name,
            display_name,
            domain: svc.domain,
            extra_domains: svc.extra_domains,
            entry_service: svc.entry_service,
            entry_port: svc.entry_port,
            health_path: "/api/health".to_string(),
            dependencies: Vec::new(),
            compose_file_path: svc.compose_file_path,
            description: Some("自动发现导入".to_string()),
            status: status.clone(),
        };

        match project_service::create_project(pool, project_req).await {
            Ok(p) => imported.push(p),
            Err(crate::error::AppError::Conflict(_)) => {
                // 已存在则跳过
            }
            Err(e) => return Err(e),
        }
    }

    Ok(imported)
}

/// 获取容器标签，返回 (compose_file_path, container_name)
async fn fetch_container_labels(name: &str, config: &Config) -> AppResult<(String, String)> {
    let docker = Docker::connect_with_socket_defaults()
        .map_err(|e| AppError::Docker(format!("连接 Docker daemon 失败: {}", e)))?;

    let info = docker
        .inspect_container(name, Some(bollard::container::InspectContainerOptions { size: false }))
        .await
        .map_err(|e| AppError::Docker(format!("查询容器 {} 失败: {}", name, e)))?;

    let labels = info.config.and_then(|c| c.labels).unwrap_or_default();
    let config_files = labels
        .get("com.docker.compose.project.config_files")
        .cloned()
        .unwrap_or_default();

    // config_files 可能包含多个文件，取第一个
    let host_path = config_files.split(',').next().map(|s| s.trim()).unwrap_or("");
    let relative = host_path
        .strip_prefix(&config.projects_host_root)
        .unwrap_or(host_path)
        .trim_start_matches('/')
        .to_string();

    let container_name = info
        .name
        .unwrap_or_else(|| name.to_string())
        .trim_start_matches('/')
        .to_string();

    Ok((relative, container_name))
}

/// 当无法读取容器标签时的兜底路径猜测
fn guess_compose_path(entry_service: &str) -> String {
    // 简单映射：entry_service 去掉 -entry 后缀，再映射到常见目录
    let base = entry_service.strip_suffix("-entry").unwrap_or(entry_service);
    let dir = match base.strip_prefix("ranxin-").unwrap_or(base) {
        "control" => "apps/ranxin-control",
        "data" => "infra/ranxin-data",
        "memory" | "agent-memory" => "apps/ranxin-agent-memory",
        "tools" => "apps/ranxin-tools",
        "skill" => "apps/ranxin-skill",
        "ranxinview" | "view" => "apps/ranxin-view",
        _ => base,
    };
    format!("{}/docker-compose.yaml", dir)
}

/// 根据项目标识生成可读显示名
fn display_name_for(name: &str, domain: &str) -> String {
    match name {
        "control" => "统一控制面",
        "data" => "数据基础设施中枢",
        "memory" => "记忆中枢",
        "tools" => "效率工具百宝箱",
        "skill" => "技能库",
        "ranxinview" | "view" => "视觉展示舱",
        _ => domain,
    }
    .to_string()
}

fn projects_root() -> String {
    std::env::var("PROJECTS_ROOT").unwrap_or_else(|_| "/projects".to_string())
}
