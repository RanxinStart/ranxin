use serde::{Deserialize, Serialize};

/// 自动发现的服务条目
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredService {
    pub entry_service: String,
    pub domain: String,
    pub extra_domains: Vec<String>,
    pub entry_port: i32,
    pub compose_file_path: String,
    pub container_name: Option<String>,
    pub running: bool,
    pub health_status: Option<String>,
}

/// 导入发现服务请求
#[derive(Debug, Clone, Deserialize)]
pub struct ImportRequest {
    /// 若为空则导入全部；否则仅导入指定 entry_service
    pub services: Vec<String>,
    /// 导入后初始状态：registered / online
    #[serde(default = "default_status")]
    pub status: String,
}

fn default_status() -> String {
    "registered".to_string()
}
