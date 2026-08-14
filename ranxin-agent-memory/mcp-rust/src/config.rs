use std::env;

/// 从环境变量读取的服务配置
pub struct Config {
    /// 后端 server 地址（如 http://server:80）
    pub server_url: String,
    /// MCP 服务监听端口
    pub port: u16,
    /// 允许的 Origin 白名单（用于 DNS rebinding 防护）
    pub allowed_origins: Vec<String>,
    /// 允许的 Host 白名单（rmcp Streamable HTTP 内置校验，防 DNS rebinding）
    pub allowed_hosts: Vec<String>,
}

impl Config {
    pub fn from_env() -> Self {
        Self {
            server_url: env::var("MCP_SERVER_URL")
                .unwrap_or_else(|_| "http://server:80".to_string()),
            port: env::var("MCP_PORT")
                .unwrap_or_else(|_| "80".to_string())
                .parse()
                .unwrap_or(80),
            allowed_origins: env::var("MCP_ALLOWED_ORIGINS")
                .unwrap_or_default()
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
            allowed_hosts: env::var("MCP_ALLOWED_HOSTS")
                .unwrap_or_default()
                .split(',')
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect(),
        }
    }
}
