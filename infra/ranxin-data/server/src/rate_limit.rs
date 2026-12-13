use std::collections::HashMap;
use std::sync::Arc;

use chrono::{DateTime, Duration, Utc};
use tokio::sync::Mutex;

/// 基于时间窗口的内存登录限速器
///
/// 按 key（通常为客户端 IP）统计一段时间内的请求次数，超过阈值即拒绝。
/// 适用于单实例部署；多实例场景需替换为 Redis 等共享存储。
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

        let list = attempts.entry(key.to_string()).or_default();
        list.retain(|t| *t > window_start);

        if list.len() >= self.max_attempts {
            return false;
        }

        list.push(now);
        true
    }
}
