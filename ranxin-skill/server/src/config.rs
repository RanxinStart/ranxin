use serde::Deserialize;

pub struct Config {
    pub database_url: String,
    pub control_url: String,
    pub file_token: String,
    pub jwt_secret: String,
    pub jwt_issuer: String,
    pub oauth_issuer: String,
    pub policy: Policy,
    pub review: Option<Review>,
}

pub struct Review {
    pub endpoint: String,
    pub model: String,
    pub key: String,
}

#[derive(Deserialize)]
pub struct Policy {
    pub app_name: String,
    pub exempt_paths: Vec<String>,
    pub public_apps: Vec<String>,
    pub secured_paths: Vec<String>,
}

impl Config {
    pub fn from_env() -> Self {
        dotenvy::from_filename("../.env").ok();
        dotenvy::dotenv().ok();
        let policy = std::env::var_os("AUTH_POLICY_FILE")
            .map(|path| std::fs::read_to_string(path).expect("Read AUTH_POLICY_FILE"))
            .unwrap_or_else(|| include_str!("../../auth-policy.toml").to_string());
        let review = std::env::var("SKILL_REVIEW_ENDPOINT").ok().map(|endpoint| {
            let url = reqwest::Url::parse(&endpoint).expect("Valid SKILL_REVIEW_ENDPOINT");
            assert_eq!(
                url.scheme(),
                "https",
                "SKILL_REVIEW_ENDPOINT requires HTTPS"
            );
            Review {
                endpoint,
                model: required("SKILL_REVIEW_MODEL"),
                key: required("SKILL_REVIEW_API_KEY"),
            }
        });
        Self {
            database_url: required("DATABASE_URL"),
            control_url: std::env::var("CONTROL_URL")
                .unwrap_or_else(|_| "http://ranxin-control-server:80".into()),
            file_token: required("SKILL_FILE_TOKEN"),
            jwt_secret: required("JWT_SECRET"),
            jwt_issuer: std::env::var("CONTROL_JWT_ISSUER")
                .unwrap_or_else(|_| "ranxin-control".into()),
            oauth_issuer: std::env::var("OAUTH_ISSUER")
                .unwrap_or_else(|_| "https://control.ranxin.cc".into())
                .trim_end_matches('/')
                .to_owned(),
            policy: toml::from_str(&policy).expect("Parse auth-policy.toml"),
            review,
        }
    }
}

fn required(name: &str) -> String {
    std::env::var(name)
        .ok()
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| panic!("{name} must be set"))
}
