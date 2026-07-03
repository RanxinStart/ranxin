use std::env;

#[derive(Clone, Debug)]
pub struct Config {
    /// 元数据库连接串（db_admin）
    pub database_url: String,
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
            export_dir: env::var("EXPORT_DIR").unwrap_or_else(|_| "/data/exports".into()),
            aes_key: env::var("DB_ADMIN_AES_KEY")
                .expect("DB_ADMIN_AES_KEY must be set"),
            auth_user: env::var("DB_ADMIN_AUTH_USER")
                .unwrap_or_else(|_| "ranxin".into()),
            auth_password: env::var("DB_ADMIN_AUTH_PASSWORD")
                .unwrap_or_else(|_| "REDACTED_REMOVED_CREDENTIAL".into()),
            jwt_secret: env::var("DB_ADMIN_JWT_SECRET")
                .expect("DB_ADMIN_JWT_SECRET must be set"),
        }
    }
}
