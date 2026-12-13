use actix_web::HttpRequest;

/// 从请求头提取客户端 IP。
///
/// 优先级：`X-Real-IP` > `X-Forwarded-For`（取第一项） > `"Unknown"`。
pub fn extract_ip(req: &HttpRequest) -> String {
    if let Some(val) = req.headers().get("X-Real-IP").and_then(|v| v.to_str().ok()) {
        let trimmed = val.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    if let Some(val) = req
        .headers()
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
    {
        if let Some(first) = val.split(',').next() {
            let trimmed = first.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    "Unknown".to_string()
}
