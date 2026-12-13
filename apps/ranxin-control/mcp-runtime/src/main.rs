fn main() -> Result<(), &'static str> {
    Err("MCP runtime is disabled. Use the HTTP Agent APIs.")
}

#[allow(dead_code)]
async fn run_mcp() {
    let c = ranxin_mcp_runtime::config::Config::from_env();
    let client = ranxin_mcp_runtime::config::http_client();
    let app = ranxin_mcp_runtime::app(c.control, c.key_file, c.issuer, client, true);
    let listener = tokio::net::TcpListener::bind(c.listen)
        .await
        .expect("listen");
    axum::serve(listener, app).await.expect("serve");
}
