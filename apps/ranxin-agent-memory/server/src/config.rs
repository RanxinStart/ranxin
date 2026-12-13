use crate::error::AppError;
use std::{env, net::IpAddr, path::PathBuf};

pub struct Config {
    pub port: u16,
    pub jwt_secret: String,
    pub jwt_issuer: String,
    pub control_url: String,
    pub trusted_proxy_ips: Vec<IpAddr>,
    pub postgres_host: String,
    pub postgres_port: u16,
    pub postgres_user: String,
    pub postgres_password: String,
    pub postgres_db: String,
    pub llm_key: String,
    pub llm_url: String,
    pub model_dir: PathBuf,
    pub build_time: String,
}
impl Config {
    pub fn from_env() -> Result<Self, AppError> {
        let var = |name: &str, default: &str| env::var(name).unwrap_or_else(|_| default.into());
        let required = |name: &str| {
            env::var(name)
                .ok()
                .filter(|v| !v.is_empty())
                .ok_or_else(|| AppError::unavailable(format!("Missing configuration: {name}")))
        };
        Ok(Self {
            port: var("PORT", "80")
                .parse()
                .map_err(|_| AppError::unavailable("Invalid PORT"))?,
            jwt_secret: required("JWT_SECRET")?,
            jwt_issuer: var("JWT_ISSUER", "ranxin-control"),
            control_url: var("CONTROL_URL", "http://ranxin-control-server:80"),
            trusted_proxy_ips: parse_trusted_proxy_ips(&var("MEMORY_TRUSTED_PROXY_IPS", ""))?,
            postgres_host: var("POSTGRES_HOST", "ranxin-postgres-data"),
            postgres_port: var("POSTGRES_PORT", "5432")
                .parse()
                .map_err(|_| AppError::unavailable("Invalid POSTGRES_PORT"))?,
            postgres_user: required("POSTGRES_USER")?,
            postgres_password: required("POSTGRES_PASSWORD")?,
            postgres_db: required("POSTGRES_DB")?,
            llm_key: var("ANTHROPIC_API_KEY", ""),
            llm_url: var("ANTHROPIC_BASE_URL", "https://api.minimaxi.com/anthropic"),
            model_dir: PathBuf::from(var("EMBEDDER_MODEL_DIR", "/models")),
            build_time: var("BUILD_TIME", option_env!("BUILD_TIME").unwrap_or("unknown")),
        })
    }
}

fn parse_trusted_proxy_ips(value: &str) -> Result<Vec<IpAddr>, AppError> {
    if value.trim().is_empty() {
        return Ok(Vec::new());
    }
    value
        .split(',')
        .map(|ip| {
            ip.trim()
                .parse::<IpAddr>()
                .map_err(|_| AppError::unavailable("Invalid MEMORY_TRUSTED_PROXY_IPS"))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn proxy_configuration_is_explicit_and_rejects_hostnames_ranges_and_empty_entries() {
        assert!(parse_trusted_proxy_ips("").unwrap().is_empty());
        assert!(parse_trusted_proxy_ips("  ").unwrap().is_empty());
        assert_eq!(
            parse_trusted_proxy_ips("127.0.0.1, fd00::2").unwrap().len(),
            2
        );
        for value in ["memory-entry", "10.0.0.0/8", "127.0.0.1,", "127.0.0.1,,::1"] {
            assert!(parse_trusted_proxy_ips(value).is_err(), "{value}");
        }
    }
}
