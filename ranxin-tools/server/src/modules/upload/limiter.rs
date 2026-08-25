use std::collections::HashMap;
use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};
use tokio::sync::Mutex;

/// 基于时间窗口的内存请求限速器
///
/// 按 key（客户端 IP）统计一段时间内的请求次数，超过阈值即拒绝。
/// 适用于单实例部署；多实例场景需替换为 Redis 等共享存储。
/// 用于限制上传类接口，防止小人批量刷图片耗尽 COS 费用。
#[derive(Clone)]
pub struct RateLimiter {
    /// key -> 最近请求时间戳列表
    attempts: Arc<Mutex<HashMap<String, Vec<DateTime<Utc>>>>>,
    /// 时间窗口内允许的最大请求次数
    max_attempts: usize,
    /// 时间窗口长度
    window: Duration,
}

impl RateLimiter {
    /// 创建一个新的限速器
    pub fn new(max_attempts: usize, window_seconds: i64) -> Self {
        Self {
            attempts: Arc::new(Mutex::new(HashMap::new())),
            max_attempts,
            window: Duration::seconds(window_seconds),
        }
    }

    /// 检查并记录一次请求
    ///
    /// 返回 true 表示允许通过；返回 false 表示已触发限速。
    pub async fn is_allowed(&self, key: &str) -> bool {
        let mut attempts = self.attempts.lock().await;
        let now = Utc::now();
        let window_start = now - self.window;

        // 全量清理过期时间戳，并移除已清空的 key，防止长期运行后 map 无限增长（内存泄漏）
        attempts.retain(|_, list| {
            list.retain(|t| *t > window_start);
            !list.is_empty()
        });

        let list = attempts.entry(key.to_string()).or_default();

        if list.len() >= self.max_attempts {
            return false;
        }

        list.push(now);
        true
    }
}

/// 从请求头中提取客户端 IP
///
/// 入口 Nginx 已设置 `X-Forwarded-For` 头（追加客户端地址），取最左值作为限流 key。
/// 直接裸连（无 Nginx 反代）时头缺失，回退为 "unknown" 共享桶。
pub fn client_ip(headers: &axum::http::HeaderMap) -> String {
    headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.split(',').next())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "unknown".into())
}