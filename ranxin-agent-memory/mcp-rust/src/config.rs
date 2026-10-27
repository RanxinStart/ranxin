use std::env;

/// 从环境变量读取的服务配置
pub struct Config {
    /// 后端 server 地址（如 http://ranxin-agent-memory-server:80，必须用 container_name）
    pub server_url: String,
    /// MCP 服务监听端口
    pub port: u16,
    /// 允许的 Origin 白名单（用于 DNS rebinding 防护）
    pub allowed_origins: Vec<String>,
    /// 允许的 Host 白名单（rmcp Streamable HTTP 内置校验，防 DNS rebinding）
    pub allowed_hosts: Vec<String>,
    /// 统一 API Key（由 ranxin-control 签发，用于 mcp-rust → server 的内部调用鉴权）。
    /// 不再依赖 task_local：rmcp 的 StreamableHttpService 执行工具时会 spawn 新 task，
    /// axum middleware 注入的 task_local 在新 task 中访问不到，导致写操作取不到 key 返回 401。
    pub api_key: String,
    pub control_url: String,
    pub oauth_issuer: String,
    pub resource_url: String,
}

impl Config {
    pub fn from_env() -> Self {
        Self {
            server_url: env::var("MCP_SERVER_URL")
                .unwrap_or_else(|_| "http://ranxin-agent-memory-server:80".to_string()),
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
            api_key: env::var("MCP_API_KEY").unwrap_or_default(),
            control_url: env::var("CONTROL_URL")
                .unwrap_or_else(|_| "http://ranxin-control-server:80".into()),
            oauth_issuer: env::var("OAUTH_ISSUER")
                .unwrap_or_else(|_| "https://control.ranxin.cc".into()),
            resource_url: env::var("MCP_RESOURCE_URL")
                .unwrap_or_else(|_| "https://memory.ranxin.cc/mcp/".into()),
        }
    }
}
