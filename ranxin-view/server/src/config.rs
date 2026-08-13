use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub database_url: String,
    pub jwt_secret: String,
    pub jwt_expiry_hours: i64,
    pub docs_dir: String,
    pub admin_user: String,
    pub admin_pass: String,
    /// ranxin-control 统一鉴权中心 URL（容器内通信）
    /// 例：http://ranxin-control-server:80
    pub control_url: String,
    /// 每个文档保留的最大版本快照数，超出后清理最旧版本
    pub max_doc_versions: i32,
}

impl Config {
    pub fn from_env() -> Self {
        // 优先从子系统根目录加载 .env（本地开发从 server/ 启动时）
        dotenvy::from_filename("../.env").ok();
        // 若已在根目录启动则加载当前目录 .env
        dotenvy::dotenv().ok();

        Self {
            host: std::env::var("HOST").unwrap_or_else(|_| "0.0.0.0".to_string()),
            port: std::env::var("PORT")
                .unwrap_or_else(|_| "80".to_string())
                .parse()
                .expect("PORT must be a number"),
            database_url: std::env::var("DATABASE_URL")
                .expect("DATABASE_URL must be set (PG connection string)"),
            jwt_secret: std::env::var("JWT_SECRET")
                .unwrap_or_else(|_| "change-me-in-production".to_string()),
            jwt_expiry_hours: std::env::var("JWT_EXPIRY_HOURS")
                .unwrap_or_else(|_| "24".to_string())
                .parse()
                .expect("JWT_EXPIRY_HOURS must be a number"),
            // docs_dir 仍需保留：assets/ 静态资源仍走文件系统
            docs_dir: std::env::var("DOCS_DIR")
                .unwrap_or_else(|_| "./files/docs".to_string()),
            admin_user: std::env::var("ADMIN_USER")
                .unwrap_or_else(|_| "admin".to_string()),
            admin_pass: std::env::var("ADMIN_PASS")
                .unwrap_or_else(|_| "admin".to_string()),
            control_url: std::env::var("CONTROL_URL")
                .unwrap_or_else(|_| "http://ranxin-control-server:80".to_string()),
            max_doc_versions: std::env::var("MAX_DOC_VERSIONS")
                .unwrap_or_else(|_| "20".to_string())
                .parse()
                .expect("MAX_DOC_VERSIONS must be a number"),
        }
    }

    pub fn addr(&self) -> String {
        format!("{}:{}", self.host, self.port)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_config_addr() {
        let config = Config {
            host: "127.0.0.1".to_string(),
            port: 9000,
            database_url: "postgres://localhost/db".to_string(),
            jwt_secret: "test".to_string(),
            jwt_expiry_hours: 24,
            docs_dir: "./docs".to_string(),
            admin_user: "admin".to_string(),
            admin_pass: "admin".to_string(),
            control_url: "http://localhost:80".to_string(),
            max_doc_versions: 20,
        };
        assert_eq!(config.addr(), "127.0.0.1:9000");
    }
}
