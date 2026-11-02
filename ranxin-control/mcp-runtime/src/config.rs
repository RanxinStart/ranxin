use std::time::Duration;
pub struct Config {
    pub control: String,
    pub issuer: String,
    pub key_file: String,
    pub listen: String,
}
impl Config {
    pub fn from_env() -> Self {
        Self {
            control: std::env::var("CONTROL_URL")
                .unwrap_or("http://ranxin-control-server:80".into()),
            issuer: std::env::var("OAUTH_ISSUER").unwrap_or("https://control.ranxin.cc".into()),
            key_file: std::env::var("MCP_RUNTIME_AUTH_FILE")
                .unwrap_or("/run/ranxin-mcp/runtime.key".into()),
            listen: std::env::var("RUNTIME_LISTEN").unwrap_or("0.0.0.0:80".into()),
        }
    }
}
pub fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(50))
        .connect_timeout(Duration::from_secs(5))
        .build()
        .expect("HTTP client")
}
