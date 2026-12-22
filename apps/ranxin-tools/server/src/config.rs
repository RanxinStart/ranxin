use dotenvy::{dotenv, from_filename};
use serde::Deserialize;

/// 鉴权策略配置（从 auth-policy.toml 读取，与加密凭证 .env 分离）
///
/// TOML 文件明文入库、不含任何密钥；修改后重启容器即生效，无需重新构建镜像。
/// 文件缺失时使用安全默认值（exempt_paths 含 health/auth，保证登录不死锁）。
#[derive(Debug, Clone, Deserialize)]
struct AuthPolicyFile {
    #[serde(default = "default_app_name")]
    app_name: String,
    #[serde(default = "default_exempt_paths")]
    exempt_paths: Vec<String>,
    #[serde(default = "default_public_apps")]
    public_apps: Vec<String>,
    #[serde(default = "default_secured_paths")]
    secured_paths: Vec<String>,
}

fn default_app_name() -> String {
    "tools".into()
}
fn default_exempt_paths() -> Vec<String> {
    vec!["/api/health".into(), "/api/auth/login".into()]
}
fn default_secured_paths() -> Vec<String> {
    vec!["/api/cfg/".into()]
}
fn default_public_apps() -> Vec<String> {
    vec!["tools".into()]
}

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub cos_secret_id: String,
    pub cos_secret_key: String,
    pub cos_bucket: String,
    pub cos_region: String,
    /// COS 自定义访问域名（如 cos.ranxin.cc），用于返回给前端的公网访问 URL。
    /// 留空时回退到默认 `{bucket}.cos.{region}.myqcloud.com` 域名。
    /// 注意：预签名 upload_url 仍使用原始 COS host，因为签名绑定 host。
    pub cos_custom_domain: Option<String>,
    /// 当前应用名称（用于应用鉴权白名单匹配，默认 tools）
    pub app_name: String,
    /// 鉴权豁免路径：命中的请求完全跳过鉴权与身份注入。
    /// 规则以 `/` 或 `*` 结尾 → 前缀匹配，否则精确匹配。默认 `/api/health,/api/auth/login`
    /// （健康检查与登录端点必须豁免，否则登录循环鉴权——Prime Directive #29）。
    pub exempt_paths: Vec<String>,
    /// 应用鉴权白名单：这些应用允许匿名读取（优先级低），业务写入始终要求登录。
    /// `tools` 默认在列，使工具子系统默认公开、数据归公共用户。
    pub public_apps: Vec<String>,
    /// 单独接口鉴权路径：即使命中应用白名单也强制要求 JWT（优先级最高）。
    pub secured_paths: Vec<String>,
    /// JWT 鉴权密钥。留空时不能取得有效身份，写入拒绝。
    pub jwt_secret: String,
    /// ranxin-control 统一鉴权中心 URL（容器内通信）
    pub control_url: String,
    /// ConfigHub 公开输出地址前缀（如 https://tools.ranxin.cc），用于生成 Token URL
    pub cfg_base_url: String,
}

impl Config {
    pub fn from_env() -> Self {
        // 优先从子系统根目录加载 .env（本地开发从 server/ 启动时）
        from_filename("../.env").ok();
        // 若已在根目录启动则加载当前目录 .env
        dotenv().ok();

        // 从明文 TOML 读取鉴权策略（文件不存在时用安全默认值）
        let policy = load_auth_policy();

        Self {
            database_url: std::env::var("DATABASE_URL").expect("DATABASE_URL must be set"),
            cos_secret_id: std::env::var("COS_SECRET_ID").expect("COS_SECRET_ID must be set"),
            cos_secret_key: std::env::var("COS_SECRET_KEY").expect("COS_SECRET_KEY must be set"),
            cos_bucket: std::env::var("COS_BUCKET").expect("COS_BUCKET must be set"),
            cos_region: std::env::var("COS_REGION").expect("COS_REGION must be set"),
            cos_custom_domain: std::env::var("COS_CUSTOM_DOMAIN")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            app_name: policy.app_name,
            exempt_paths: policy.exempt_paths,
            public_apps: policy.public_apps,
            secured_paths: policy.secured_paths,
            jwt_secret: std::env::var("JWT_SECRET").unwrap_or_default(),
            control_url: std::env::var("CONTROL_URL")
                .unwrap_or_else(|_| "http://ranxin-control-server:80".into()),
            cfg_base_url: std::env::var("CFG_BASE_URL")
                .unwrap_or_else(|_| "https://tools.ranxin.cc".into())
                .trim_end_matches('/')
                .to_string(),
        }
    }
}

/// 从 auth-policy.toml 读取鉴权策略配置。
///
/// 文件路径优先用环境变量 `AUTH_POLICY_CONFIG` 指定，否则按相对路径
/// `../auth-policy.toml`（从 server/ 启动）→ `./auth-policy.toml`（容器内）顺序探测。
/// 文件缺失或解析失败时使用安全默认值并 warn，不阻止服务启动。
fn load_auth_policy() -> AuthPolicyFile {
    // 环境变量指定的路径优先
    if let Ok(path) = std::env::var("AUTH_POLICY_CONFIG") {
        return read_toml(&path).unwrap_or_else(|| {
            tracing::warn!("AUTH_POLICY_CONFIG 指定的 {} 读取失败，使用默认策略", path);
            AuthPolicyFile {
                app_name: default_app_name(),
                exempt_paths: default_exempt_paths(),
                public_apps: default_public_apps(),
                secured_paths: default_secured_paths(),
            }
        });
    }

    // 探测相对路径
    for path in ["../auth-policy.toml", "./auth-policy.toml"] {
        if std::path::Path::new(path).exists() {
            return read_toml(path).unwrap_or_else(|| {
                tracing::warn!("{} 解析失败，使用默认策略", path);
                AuthPolicyFile {
                    app_name: default_app_name(),
                    exempt_paths: default_exempt_paths(),
                    public_apps: default_public_apps(),
                    secured_paths: default_secured_paths(),
                }
            });
        }
    }

    tracing::info!("未找到 auth-policy.toml，使用默认鉴权策略");
    AuthPolicyFile {
        app_name: default_app_name(),
        exempt_paths: default_exempt_paths(),
        public_apps: default_public_apps(),
        secured_paths: default_secured_paths(),
    }
}

/// 读取并解析 TOML 文件
fn read_toml(path: &str) -> Option<AuthPolicyFile> {
    let content = std::fs::read_to_string(path).ok()?;
    toml::from_str(&content).map_err(|e| {
        tracing::warn!("{} TOML 解析失败: {}", path, e);
        e
    }).ok()
}
