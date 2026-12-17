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
        }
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
