use dotenvy::{dotenv, from_filename};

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
    /// JWT 鉴权密钥。留空时跳过鉴权（开发模式兼容）。
    pub jwt_secret: String,
    /// ranxin-control 统一鉴权中心 URL（容器内通信）
    pub control_url: String,
}

impl Config {
    pub fn from_env() -> Self {
        // 优先从子系统根目录加载 .env（本地开发从 server/ 启动时）
        from_filename("../.env").ok();
        // 若已在根目录启动则加载当前目录 .env
        dotenv().ok();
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
            jwt_secret: std::env::var("JWT_SECRET").unwrap_or_default(),
            control_url: std::env::var("CONTROL_URL")
                .unwrap_or_else(|_| "http://ranxin-control-server:80".into()),
        }
    }
}
