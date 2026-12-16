//! JWT issuing/validation and password hashing.
//!
//! - Access tokens are short lived and carry `typ = "access"`.
//! - Refresh tokens are opaque random strings; only their SHA-256 hash is
//!   stored in the database, so a database leak cannot be replayed.

use argon2::password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, SaltString};
use argon2::{Argon2, PasswordVerifier};
use axum::extract::{FromRef, FromRequestParts};
use axum::http::request::Parts;
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::error::ApiError;
use crate::state::AppState;

pub const ACCESS_TYPE: &str = "access";
pub const REFRESH_TYPE: &str = "refresh";

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    /// User id.
    pub sub: Uuid,
    pub email: String,
    /// Token type: `access` or `refresh`.
    pub typ: String,
    pub iat: i64,
    pub exp: i64,
}

/// Authenticated caller, extracted from the `Authorization: Bearer <jwt>`
/// header. Rejections map to 401 so protected routes never leak data.
pub struct AuthUser(pub Claims);

impl<S> FromRequestParts<S> for AuthUser
where
    S: Send + Sync,
    AppState: FromRef<S>,
{
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Self::Rejection> {
        let app_state = AppState::from_ref(state);

        let header = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            .ok_or_else(|| ApiError::Unauthorized("missing Authorization header".into()))?;

        let token = header
            .strip_prefix("Bearer ")
            .ok_or_else(|| ApiError::Unauthorized("expected a Bearer token".into()))?;

        let claims = decode_token(&app_state.config.jwt_secret, token, ACCESS_TYPE)?;
        Ok(AuthUser(claims))
    }
}

pub fn issue_token(
    secret: &str,
    user_id: Uuid,
    email: &str,
    typ: &str,
    ttl_secs: i64,
) -> Result<String, ApiError> {
    let now = Utc::now();
    let claims = Claims {
        sub: user_id,
        email: email.to_string(),
        typ: typ.to_string(),
        iat: now.timestamp(),
        exp: (now + Duration::seconds(ttl_secs)).timestamp(),
    };
    encode(
        &Header::default(),
        &claims,
        &EncodingKey::from_secret(secret.as_bytes()),
    )
    .map_err(|e| {
        tracing::error!("failed to sign token: {e:?}");
        ApiError::Internal("could not sign token".into())
    })
}

pub fn decode_token(secret: &str, token: &str, expected_type: &str) -> Result<Claims, ApiError> {
    let data = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &Validation::default(),
    )
    .map_err(|_| ApiError::Unauthorized("invalid or expired token".into()))?;

    if data.claims.typ != expected_type {
        return Err(ApiError::Unauthorized("wrong token type".into()));
    }
    Ok(data.claims)
}

pub fn hash_password(password: &str) -> Result<String, ApiError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|e| {
            tracing::error!("password hashing failed: {e:?}");
            ApiError::Internal("could not hash password".into())
        })
}

pub fn verify_password(password: &str, stored: &str) -> Result<bool, ApiError> {
    let parsed = PasswordHash::new(stored).map_err(|e| {
        tracing::error!("stored hash unreadable: {e:?}");
        ApiError::Internal("stored password hash is invalid".into())
    })?;
    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed)
        .is_ok())
}

/// SHA-256 of a refresh token, hex encoded. Only this value is persisted.
pub fn hash_refresh_token(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

/// Cryptographically random opaque refresh token (256 bits).
pub fn new_refresh_token() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_roundtrip() {
        let hash = hash_password("correct horse battery staple").unwrap();
        assert!(verify_password("correct horse battery staple", &hash).unwrap());
        assert!(!verify_password("wrong password", &hash).unwrap());
        // Argon2 hashes are not plaintext.
        assert!(!hash.contains("correct horse"));
    }

    #[test]
    fn access_and_refresh_tokens_are_typed() {
        let secret = "unit-test-secret-with-at-least-32-chars!";
        let id = Uuid::new_v4();
        let access = issue_token(secret, id, "a@b.c", ACCESS_TYPE, 900).unwrap();
        let refresh = issue_token(secret, id, "a@b.c", REFRESH_TYPE, 604800).unwrap();

        assert!(decode_token(secret, &access, ACCESS_TYPE).is_ok());
        assert!(decode_token(secret, &refresh, REFRESH_TYPE).is_ok());
        // Cross-use is rejected: an access token cannot be replayed as refresh.
        assert!(decode_token(secret, &access, REFRESH_TYPE).is_err());
        assert!(decode_token("another-secret-with-32-characters!!", &access, ACCESS_TYPE).is_err());
    }

    #[test]
    fn refresh_tokens_are_hashed_not_stored() {
        let token = new_refresh_token();
        let stored = hash_refresh_token(&token);
        assert_eq!(stored.len(), 64);
        assert_ne!(stored, token);
        assert!(!stored.contains(&token));
    }
}
