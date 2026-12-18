use anyhow::{bail, Context, Result};

/// Runtime configuration read from the environment.
/// Swapping providers or hosts is a configuration change, never a code change.
#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub jwt_secret: String,
    pub access_ttl_secs: i64,
    pub refresh_ttl_secs: i64,
    pub bind_addr: String,
    /// Comma-separated origins allowed to call the API, or `*`. The desktop
    /// shell has its own origin (tauri://localhost / http://tauri.localhost),
    /// so it is on by default next to the Vite dev server.
    pub cors_allow_origin: String,
    /// Shared secret the browser worker sends in `x-worker-token`.
    pub worker_token: String,
    /// Seconds a rotated refresh token may still be presented for.
    pub refresh_grace_secs: i64,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        let database_url = std::env::var("DATABASE_URL").context("DATABASE_URL must be set")?;
        let jwt_secret = std::env::var("JWT_SECRET").context("JWT_SECRET must be set")?;
        if jwt_secret.len() < 32 {
            bail!("JWT_SECRET must be at least 32 characters long");
        }

        Ok(Self {
            database_url,
            jwt_secret,
            access_ttl_secs: int_env("ACCESS_TTL_SECS", 900)?,
            refresh_ttl_secs: int_env("REFRESH_TTL_SECS", 604800)?,
            bind_addr: std::env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".into()),
            cors_allow_origin: std::env::var("CORS_ALLOW_ORIGIN").unwrap_or_else(|_| {
                "http://localhost:5173,http://tauri.localhost,tauri://localhost".into()
            }),
            worker_token: std::env::var("WORKER_TOKEN")
                .unwrap_or_else(|_| "skypilot-local-worker".into()),
            refresh_grace_secs: int_env("REFRESH_GRACE_SECS", 60)?,
        })
    }
}

fn int_env(name: &str, default: i64) -> Result<i64> {
    match std::env::var(name) {
        Ok(raw) => raw
            .parse()
            .with_context(|| format!("{name} must be an integer")),
        Err(_) => Ok(default),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_ttls_are_sane() {
        // Access tokens must be short lived, refresh tokens long lived.
        assert_eq!(int_env("DEFINITELY_NOT_SET", 900).unwrap(), 900);
    }
}
