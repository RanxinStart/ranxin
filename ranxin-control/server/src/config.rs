use std::env;

/// 应用运行时配置
#[derive(Clone, Debug)]
pub struct Config {
    /// 元数据库连接 URL
    pub database_url: String,
    /// Gateway 生成配置输出目录
    pub gateway_config_dir: String,
    /// Nginx Gateway 容器名，用于 docker exec reload
    pub nginx_container_name: String,
    /// Docker socket 路径
    pub docker_socket_path: String,
    /// 宿主机上项目根目录路径，用于自动发现时转换 compose 文件路径
    pub projects_host_root: String,
}

impl Config {
    /// 从环境变量加载配置
    pub fn from_env() -> Self {
        dotenvy::dotenv().ok();

        Self {
            database_url: env::var("DATABASE_URL").expect("DATABASE_URL must be set"),
            gateway_config_dir: env::var("GATEWAY_CONFIG_DIR").unwrap_or_else(|_| "/data/nginx-generated".to_string()),
            nginx_container_name: env::var("NGINX_CONTAINER_NAME").unwrap_or_else(|_| "ranxin-nginx-gateway".to_string()),
            docker_socket_path: env::var("DOCKER_SOCKET_PATH").unwrap_or_else(|_| "/var/run/docker.sock".to_string()),
            projects_host_root: env::var("PROJECTS_HOST_ROOT").unwrap_or_else(|_| "/home/ranxin/project/ranxin".to_string()),
        }
    }
}
