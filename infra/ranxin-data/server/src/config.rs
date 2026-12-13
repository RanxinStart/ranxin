use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    /// 元数据库连接串（db_admin）
    pub database_url: String,
    /// PG 超管账号，用于启动时集中执行业务库 migration（DDL）
    pub postgres_user: String,
    /// PG 超管密码；若未设置，则跳过业务库 migration（依赖首次 init）
    pub postgres_password: Option<String>,
    /// PG 主机地址
    pub postgres_host: String,
    /// PG 端口
    pub postgres_port: String,
    /// 导出文件存放目录（容器内挂载路径）
    pub export_dir: String,
    /// AES 加密密钥（base64），用于 admin_db_assets.db_password
    pub aes_key: String,
    /// 登录账号
    pub auth_user: String,
    /// 登录密码
    pub auth_password: String,
    /// JWT 签名密钥
    pub jwt_secret: String,
    /// ranxin-control 统一鉴权中心 URL（容器内通信）
    pub control_url: String,
}

impl Config {
    pub fn from_env() -> Self {
        // 优先从子系统根目录加载 .env（本地开发从 server/ 启动时）
        dotenvy::from_filename("../.env").ok();
        // 若已在根目录启动则加载当前目录 .env
        dotenvy::dotenv().ok();

        Self {
            database_url: env::var("DATABASE_URL")
                .expect("DATABASE_URL must be set"),
            postgres_user: env::var("POSTGRES_USER").unwrap_or_else(|_| "ranxin".into()),
            postgres_password: env::var("POSTGRES_PASSWORD").ok(),
            postgres_host: env::var("POSTGRES_HOST").unwrap_or_else(|_| "ranxin-postgres-data".into()),
            postgres_port: env::var("POSTGRES_PORT").unwrap_or_else(|_| "5432".into()),
            export_dir: env::var("EXPORT_DIR").unwrap_or_else(|_| "/data/exports".into()),
            aes_key: env::var("DB_ADMIN_AES_KEY")
                .expect("DB_ADMIN_AES_KEY must be set"),
            auth_user: env::var("DB_ADMIN_AUTH_USER")
                .unwrap_or_else(|_| "ranxin".into()),
            auth_password: env::var("DB_ADMIN_AUTH_PASSWORD")
                .unwrap_or_else(|_| "REDACTED_REMOVED_CREDENTIAL".into()),
            // 优先使用统一的 JWT_SECRET（由 ranxin-control 共享），
            // 兼容旧变量名 DB_ADMIN_JWT_SECRET
            jwt_secret: env::var("JWT_SECRET")
                .or_else(|_| env::var("DB_ADMIN_JWT_SECRET"))
                .expect("JWT_SECRET (or DB_ADMIN_JWT_SECRET) must be set"),
            control_url: env::var("CONTROL_URL")
                .unwrap_or_else(|_| "http://ranxin-control-server:80".into()),
        }
    }

    /// 构造指定业务库的超管连接串
    pub fn business_database_url(&self, db_name: &str) -> Option<String> {
        let password = self.postgres_password.as_ref()?;
        Some(format!(
            "postgres://{}:{}@{}:{}/{}",
            urlencoding::encode(&self.postgres_user),
            urlencoding::encode(password),
            self.postgres_host,
            self.postgres_port,
            db_name
        ))
    }
}
