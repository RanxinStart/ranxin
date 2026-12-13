use std::{
    collections::{HashMap, VecDeque},
    sync::Mutex,
    time::{Duration, Instant},
};

pub struct RateLimiter {
    entries: Mutex<HashMap<String, VecDeque<Instant>>>,
    limit: usize,
    window: Duration,
    capacity: usize,
}

impl RateLimiter {
    pub fn new(limit: usize, window: Duration, capacity: usize) -> Self {
        Self {
            entries: Mutex::new(HashMap::new()),
            limit,
            window,
            capacity,
        }
    }

    pub fn allow(&self, key: String) -> bool {
        self.allow_at(key, Instant::now())
    }

    fn allow_at(&self, key: String, now: Instant) -> bool {
        let Ok(mut entries) = self.entries.lock() else {
            return false;
        };
        entries.retain(|_, attempts| {
            while attempts
                .front()
                .is_some_and(|t| now.duration_since(*t) >= self.window)
            {
                attempts.pop_front();
            }
            !attempts.is_empty()
        });
        if !entries.contains_key(&key) && entries.len() >= self.capacity {
            return false;
        }
        let attempts = entries.entry(key).or_default();
        if attempts.len() >= self.limit {
            return false;
        }
        attempts.push_back(now);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_each_identity_and_expires_without_unbounded_growth() {
        let limiter = RateLimiter::new(2, Duration::from_secs(60), 2);
        let now = Instant::now();
        assert!(limiter.allow_at("ip:user".into(), now));
        assert!(limiter.allow_at("ip:user".into(), now));
        assert!(!limiter.allow_at("ip:user".into(), now));
        assert!(limiter.allow_at("ip:other".into(), now));
        assert!(!limiter.allow_at("ip:third".into(), now));
        assert!(limiter.allow_at("ip:third".into(), now + Duration::from_secs(60)));
    }
}
