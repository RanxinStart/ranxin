use std::collections::HashMap;
use std::sync::Mutex;

use chrono::{DateTime, Duration, Utc};

/// 登录限流器：基于滑动时间窗口的内存计数器。
///
/// 按 `{ip}:{username}` 维度记录登录尝试时间戳，窗口内超出阈值后拒绝请求。
/// 通过 `actix_web::web::Data` 共享，内部用 `Mutex` 保证线程安全。
pub struct RateLimiter {
    attempts: Mutex<HashMap<String, Vec<DateTime<Utc>>>>,
    max_attempts: usize,
    window: Duration,
}

impl RateLimiter {
    /// 创建限流器。
    ///
    /// - `max_attempts`: 窗口内允许的最大尝试次数
    /// - `window_minutes`: 时间窗口长度（分钟）
    pub fn new(max_attempts: usize, window_minutes: i64) -> Self {
        Self {
            attempts: Mutex::new(HashMap::new()),
            max_attempts,
            window: Duration::minutes(window_minutes),
        }
    }

    /// 检查并记录一次尝试。
    ///
    /// 先清除窗口外的旧记录（滑动窗口），再判断是否超限；
    /// 超限时返回 `Err(message)` 且不再记录本次尝试，避免窗口被无限延展。
    pub fn check_and_record(&self, key: &str) -> Result<(), String> {
        let now = Utc::now();
        let cutoff = now - self.window;

        let mut attempts = self
            .attempts
            .lock()
            .expect("rate limiter mutex poisoned");
        let entry = attempts.entry(key.to_string()).or_insert_with(Vec::new);

        // 滑动窗口：移除早于 cutoff 的旧记录
        entry.retain(|t| *t > cutoff);

        if entry.len() >= self.max_attempts {
            return Err(format!(
                "Too many login attempts, please try again later"
            ));
        }

        entry.push(now);
        Ok(())
    }
}
