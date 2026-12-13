use std::env;

/// 应用运行时配置
#[derive(Clone, Debug)]
pub struct Config {
    pub file_store_dir: std::path::PathBuf,
    pub file_project_keys: std::collections::HashMap<String, String>,
    pub runtime_auth_file: Option<String>,
    pub oauth_issuer: String,
    /// Control 对外地址，用于拼认领链接
    pub public_url: String,
    pub oauth_resources: Vec<crate::modules::oauth::model::Resource>,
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
    /// 管理员账号（用于首次播种 super_admin 用户，之后从 DB 验证）
    pub admin_user: String,
    /// 管理员密码（明文配置在 .env，仅用于首次播种 super_admin）
    pub admin_password: String,
    /// JWT 签名密钥
    pub jwt_secret: String,
    /// JWT 过期时长（小时）
    pub jwt_expiry_hours: i64,
    /// JWT 签发者标识（iss claim）
    pub jwt_issuer: String,
    /// API Key 可逆加密密钥（AES-256-GCM，来自 CONTROL_AES_KEY）。
    /// 启动时解析一次；未配置时 API Key 仅 bcrypt 存储（不可回显）。
    pub aes_key: Option<[u8; 32]>,
}

impl Config {
    /// 从环境变量加载配置
    pub fn from_env() -> Self {
        // 优先从子系统根目录加载 .env（本地开发从 server/ 启动时）
        dotenvy::from_filename("../.env").ok();
        // 若已在根目录启动则加载当前目录 .env
        dotenvy::dotenv().ok();

        Self {
            file_store_dir: env::var_os("FILE_STORE_DIR")
                .map(Into::into)
                .unwrap_or_else(|| "/data/file-center".into()),
            file_project_keys: env::var("FILE_PROJECT_KEYS_JSON")
                .ok()
                .map(|value| serde_json::from_str(&value).expect("Invalid FILE_PROJECT_KEYS_JSON"))
                .unwrap_or_default(),
            runtime_auth_file: env::var("MCP_RUNTIME_AUTH_FILE").ok(),
            oauth_issuer: env::var("OAUTH_ISSUER")
                .unwrap_or_else(|_| "https://control.ranxin.cc".into())
                .trim_end_matches('/')
                .to_string(),
            public_url: env::var("CONTROL_PUBLIC_URL")
                .unwrap_or_else(|_| "https://control.ranxin.cc".into())
                .trim_end_matches('/')
                .to_string(),
            oauth_resources: serde_json::from_str(
                &env::var("OAUTH_RESOURCES_JSON")
                    .unwrap_or_else(|_| include_str!("modules/oauth/resources.json").to_string()),
            )
            .expect("Invalid OAUTH_RESOURCES_JSON"),
            database_url: env::var("DATABASE_URL").expect("DATABASE_URL must be set"),
            gateway_config_dir: env::var("GATEWAY_CONFIG_DIR")
                .unwrap_or_else(|_| "/data/nginx-generated".to_string()),
            nginx_container_name: env::var("NGINX_CONTAINER_NAME")
                .unwrap_or_else(|_| "ranxin-nginx-gateway".to_string()),
            docker_socket_path: env::var("DOCKER_SOCKET_PATH")
                .unwrap_or_else(|_| "/var/run/docker.sock".to_string()),
            projects_host_root: env::var("PROJECTS_HOST_ROOT")
                .unwrap_or_else(|_| "/home/ranxin/project/ranxin".to_string()),
            admin_user: env::var("CONTROL_ADMIN_USER").unwrap_or_else(|_| "ranxin".to_string()),
            admin_password: env::var("CONTROL_ADMIN_PASSWORD")
                .expect("CONTROL_ADMIN_PASSWORD must be set"),
            jwt_secret: env::var("JWT_SECRET")
                .or_else(|_| env::var("CONTROL_JWT_SECRET"))
                .expect("JWT_SECRET (or CONTROL_JWT_SECRET) must be set"),
            jwt_expiry_hours: env::var("CONTROL_JWT_EXPIRY_HOURS")
                .ok()
                .and_then(|v| v.parse::<i64>().ok())
                .unwrap_or(24),
            jwt_issuer: env::var("CONTROL_JWT_ISSUER")
                .unwrap_or_else(|_| "ranxin-control".to_string()),
            // 启动时一次性解析 AES 密钥（fail-fast：配置非法直接启动失败，
            // 避免运行时每个请求懒解析/panic）
            aes_key: crate::crypto::parse_aes_key(env::var("CONTROL_AES_KEY").ok())
                .unwrap_or_else(|e| panic!("{}", e)),
        }
    }
}
