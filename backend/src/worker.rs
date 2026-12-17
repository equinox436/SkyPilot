//! Authentication for the browser worker (Phase 7).
//!
//! The worker is a separate process with no browser session, so it presents a
//! shared secret in `x-worker-token` instead of a JWT. Both sides are hashed
//! before comparison, so the time taken reveals nothing about the secret.

use axum::extract::{FromRef, FromRequestParts};
use axum::http::request::Parts;
use sha2::{Digest, Sha256};

use crate::error::ApiError;
use crate::state::AppState;

/// Marker extractor: the request came from a worker holding the right secret.
/// Every successful extraction also records a heartbeat.
pub struct WorkerUser;

impl<S> FromRequestParts<S> for WorkerUser
where
    S: Send + Sync,
    AppState: FromRef<S>,
{
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let app_state = AppState::from_ref(state);

        let provided = parts
            .headers
            .get("x-worker-token")
            .and_then(|value| value.to_str().ok())
            .unwrap_or_default();

        if !same_secret(provided, &app_state.config.worker_token) {
            return Err(ApiError::Unauthorized("invalid worker token".into()));
        }

        app_state.touch_worker();
        Ok(WorkerUser)
    }
}

/// SHA-256 on both sides keeps the comparison independent of the secret: the
/// work done does not depend on how many leading bytes match.
fn same_secret(provided: &str, expected: &str) -> bool {
    Sha256::digest(provided.as_bytes()) == Sha256::digest(expected.as_bytes())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn secret_comparison_is_exact() {
        assert!(same_secret(
            "skypilot-local-worker",
            "skypilot-local-worker"
        ));
        assert!(!same_secret(
            "skypilot-local-worke",
            "skypilot-local-worker"
        ));
        assert!(!same_secret("", "skypilot-local-worker"));
        assert!(same_secret("", ""));
    }
}
