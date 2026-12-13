use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

/// 最大连续失败次数
const MAX_FAILURES: u32 = 5;
/// 锁定时长（15 分钟）
const LOCKOUT_DURATION: Duration = Duration::from_secs(15 * 60);

#[derive(Debug, Clone, Default)]
struct Attempt {
    failures: u32,
    locked_until: Option<Instant>,
}

/// 基于 (IP, 用户名) 的登录限流器
///
/// 连续失败达到阈值后锁定一段时间，防止暴力枚举。
/// 当前为内存实现，服务重启后计数清零。
#[derive(Clone)]
pub struct LoginRateLimiter {
    inner: Arc<Mutex<HashMap<(String, String), Attempt>>>,
}

impl LoginRateLimiter {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    /// 检查该来源是否仍处于锁定状态
    pub async fn is_locked(&self, key: &(String, String)) -> bool {
        let mut map = self.inner.lock().await;
        let now = Instant::now();
        let attempt = map.entry(key.clone()).or_default();

        if let Some(locked) = attempt.locked_until {
            if now < locked {
                return true;
            }
            // 锁定已过期，清理
            attempt.locked_until = None;
            attempt.failures = 0;
        }
        false
    }

    /// 记录一次失败，达到阈值则锁定
    pub async fn record_failure(&self, key: &(String, String)) {
        let mut map = self.inner.lock().await;
        let now = Instant::now();
        let attempt = map.entry(key.clone()).or_default();

        // 如果仍在锁定期内（理论上 is_locked 会先拦截），不再累加
        if let Some(locked) = attempt.locked_until {
            if now < locked {
                return;
            }
            attempt.locked_until = None;
            attempt.failures = 0;
        }

        attempt.failures += 1;
        if attempt.failures >= MAX_FAILURES {
            attempt.locked_until = Some(now + LOCKOUT_DURATION);
            attempt.failures = 0;
        }
    }

    /// 登录成功后清理该来源记录
    pub async fn reset(&self, key: &(String, String)) {
        let mut map = self.inner.lock().await;
        map.remove(key);
    }
}
