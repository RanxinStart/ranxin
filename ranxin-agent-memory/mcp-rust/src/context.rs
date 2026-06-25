/// 请求级上下文变量（通过 axum middleware 注入）
tokio::task_local! {
    /// 当前请求的 API Key
    pub static API_KEY: String;
    /// 当前请求的客户端标识
    pub static CLIENT_NAME: String;
}
