use std::{
    collections::{HashMap, VecDeque},
    sync::Arc,
    time::{Duration, Instant},
};
use tokio::sync::Mutex;

const MAX_REQUESTS: usize = 10;
const WINDOW: Duration = Duration::from_secs(60);

/// 临时注册接口的滑动窗口限流：每个 IP 每分钟最多 10 次。
/// 当前为单实例内存实现，重启后计数清零。
#[derive(Clone)]
pub struct RegistrationLimiter {
    inner: Arc<Mutex<HashMap<String, VecDeque<Instant>>>>,
}

impl RegistrationLimiter {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn allow(&self, key: &str) -> bool {
        let now = Instant::now();
        let mut map = self.inner.lock().await;
        let queue = map.entry(key.to_owned()).or_default();
        while queue
            .front()
            .is_some_and(|at| now.duration_since(*at) >= WINDOW)
        {
            queue.pop_front();
        }
        if queue.len() >= MAX_REQUESTS {
            return false;
        }
        queue.push_back(now);
        map.retain(|_, queue| {
            queue
                .back()
                .is_some_and(|at| now.duration_since(*at) < WINDOW)
        });
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn limits_to_ten_per_window() {
        let limiter = RegistrationLimiter::new();
        for _ in 0..MAX_REQUESTS {
            assert!(limiter.allow("127.0.0.1").await);
        }
        assert!(!limiter.allow("127.0.0.1").await);
        assert!(limiter.allow("127.0.0.2").await);
    }
}
