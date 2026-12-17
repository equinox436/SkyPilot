use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use sqlx::postgres::PgPoolOptions;
use sqlx::PgPool;

use crate::config::Config;

/// Shared application state, cloned cheaply into every handler.
#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub config: std::sync::Arc<Config>,
    pub login_limiter: std::sync::Arc<LoginLimiter>,
    /// Fan-out bus behind the `/api/v1/ws` live channel.
    pub events: tokio::sync::broadcast::Sender<crate::events::Envelope>,
    /// When the browser worker last called in; drives the sidebar indicator.
    pub worker_seen: std::sync::Arc<std::sync::Mutex<Option<Instant>>>,
}

impl AppState {
    pub async fn new(config: Config) -> anyhow::Result<Self> {
        let db = PgPoolOptions::new()
            .max_connections(5)
            .connect(&config.database_url)
            .await?;
        Ok(Self::from_pool(db, config))
    }

    pub fn from_pool(db: PgPool, config: Config) -> Self {
        Self {
            db,
            config: std::sync::Arc::new(config),
            login_limiter: std::sync::Arc::new(LoginLimiter::default()),
            events: crate::events::channel(),
            worker_seen: std::sync::Arc::new(std::sync::Mutex::new(None)),
        }
    }

    /// Records a worker call. Any authenticated worker endpoint refreshes it.
    pub fn touch_worker(&self) {
        let mut seen = self
            .worker_seen
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        *seen = Some(Instant::now());
    }

    /// The worker is "online" when it checked in recently.
    pub fn worker_online(&self) -> bool {
        let seen = self
            .worker_seen
            .lock()
            .unwrap_or_else(|err| err.into_inner());
        seen.is_some_and(|at| at.elapsed() < Duration::from_secs(45))
    }
}

/// Fixed-window rate limiter for login attempts, keyed by client address.
/// Phase 2 requirement: "rate limiting on login".
#[derive(Default)]
pub struct LoginLimiter {
    hits: Mutex<HashMap<String, Vec<Instant>>>,
}

impl LoginLimiter {
    const WINDOW: Duration = Duration::from_secs(60);
    const MAX_ATTEMPTS: usize = 10;

    /// Returns `true` when the key may attempt a login.
    pub fn allow(&self, key: &str) -> bool {
        let now = Instant::now();
        let mut map = match self.hits.lock() {
            Ok(m) => m,
            Err(poisoned) => poisoned.into_inner(),
        };

        let entry = map.entry(key.to_string()).or_default();
        entry.retain(|t| now.duration_since(*t) < Self::WINDOW);

        if entry.len() >= Self::MAX_ATTEMPTS {
            return false;
        }
        entry.push(now);
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limiter_blocks_after_max_attempts() {
        let limiter = LoginLimiter::default();
        for _ in 0..LoginLimiter::MAX_ATTEMPTS {
            assert!(limiter.allow("127.0.0.1"));
        }
        assert!(!limiter.allow("127.0.0.1"));
        // A different client is unaffected.
        assert!(limiter.allow("10.0.0.1"));
    }
}
