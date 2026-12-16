use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::routing::post;
use axum::{Json, Router};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::auth::{
    hash_password, hash_refresh_token, issue_token, new_refresh_token, verify_password, ACCESS_TYPE,
};
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/register", post(register))
        .route("/login", post(login))
        .route("/refresh", post(refresh))
        .route("/logout", post(logout))
}

#[derive(Debug, Deserialize)]
pub struct Credentials {
    pub email: String,
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct RefreshRequest {
    pub refresh_token: String,
}

#[derive(Debug, Serialize)]
pub struct UserOut {
    pub id: Uuid,
    pub email: String,
}

#[derive(Debug, Serialize)]
pub struct TokenResponse {
    pub access_token: String,
    pub refresh_token: String,
    pub token_type: &'static str,
    pub expires_in: i64,
    pub user: UserOut,
}

#[derive(Debug, FromRow)]
struct UserRow {
    id: Uuid,
    email: String,
    password_hash: String,
}

fn validate_credentials(email: &str, password: &str) -> ApiResult<()> {
    let email = email.trim();
    if email.len() < 3 || !email.contains('@') || !email.contains('.') {
        return Err(ApiError::BadRequest("enter a valid email address".into()));
    }
    if password.len() < 8 {
        return Err(ApiError::BadRequest(
            "password must be at least 8 characters".into(),
        ));
    }
    Ok(())
}

/// Issues a fresh access/refresh pair and persists the refresh token hash.
async fn issue_pair(state: &AppState, user_id: Uuid, email: &str) -> ApiResult<TokenResponse> {
    let access = issue_token(
        &state.config.jwt_secret,
        user_id,
        email,
        ACCESS_TYPE,
        state.config.access_ttl_secs,
    )?;
    let refresh = new_refresh_token();
    let expires_at = Utc::now() + Duration::seconds(state.config.refresh_ttl_secs);

    sqlx::query(
        "INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4)",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(hash_refresh_token(&refresh))
    .bind(expires_at)
    .execute(&state.db)
    .await?;

    Ok(TokenResponse {
        access_token: access,
        refresh_token: refresh,
        token_type: "Bearer",
        expires_in: state.config.access_ttl_secs,
        user: UserOut {
            id: user_id,
            email: email.to_string(),
        },
    })
}

/// Phase 2: registration. Creates the account and signs the user in.
pub async fn register(
    State(state): State<AppState>,
    Json(creds): Json<Credentials>,
) -> ApiResult<(StatusCode, Json<TokenResponse>)> {
    validate_credentials(&creds.email, &creds.password)?;
    let email = creds.email.trim().to_lowercase();
    let password_hash = hash_password(&creds.password)?;

    let user = sqlx::query_as::<_, UserRow>(
        "INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3) \
         RETURNING id, email, password_hash",
    )
    .bind(Uuid::new_v4())
    .bind(&email)
    .bind(&password_hash)
    .fetch_one(&state.db)
    .await?;

    tracing::info!(user_id = %user.id, "user registered");
    crate::activity::record(
        &state.db,
        user.id,
        "Account created",
        &user.email,
        "recorded",
    )
    .await;
    let tokens = issue_pair(&state, user.id, &user.email).await?;
    Ok((StatusCode::CREATED, Json(tokens)))
}

/// Phase 2: login with rate limiting per email+client.
pub async fn login(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(creds): Json<Credentials>,
) -> ApiResult<Json<TokenResponse>> {
    let email = creds.email.trim().to_lowercase();
    let client = headers
        .get("x-forwarded-for")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("direct");
    let key = format!("{email}|{client}");

    if !state.login_limiter.allow(&key) {
        return Err(ApiError::TooManyRequests(
            "too many login attempts, try again in a minute".into(),
        ));
    }

    let user =
        sqlx::query_as::<_, UserRow>("SELECT id, email, password_hash FROM users WHERE email = $1")
            .bind(&email)
            .fetch_optional(&state.db)
            .await?;

    // Same error for unknown email and wrong password: no account enumeration.
    // hash_password burns roughly the same CPU as a verification so response
    // timing does not reveal which accounts exist.
    let user = match user {
        Some(u) => u,
        None => {
            let _ = hash_password(&creds.password);
            return Err(ApiError::Unauthorized("invalid email or password".into()));
        }
    };

    if !verify_password(&creds.password, &user.password_hash)? {
        return Err(ApiError::Unauthorized("invalid email or password".into()));
    }

    tracing::info!(user_id = %user.id, "user logged in");
    Ok(Json(issue_pair(&state, user.id, &user.email).await?))
}

/// Phase 2: refresh with rotation - the old token is invalidated on use.
///
/// Refresh tokens are opaque random strings (only their SHA-256 hash is
/// stored), so they are looked up directly rather than decoded like the
/// signed access token.
pub async fn refresh(
    State(state): State<AppState>,
    Json(req): Json<RefreshRequest>,
) -> ApiResult<Json<TokenResponse>> {
    let token_hash = hash_refresh_token(&req.refresh_token);
    let row = sqlx::query_as::<_, (Uuid, Uuid, String)>(
        "SELECT rt.id, rt.user_id, u.email \
         FROM refresh_tokens rt JOIN users u ON u.id = rt.user_id \
         WHERE rt.token_hash = $1 AND rt.expires_at > now()",
    )
    .bind(&token_hash)
    .fetch_optional(&state.db)
    .await?;

    let (token_id, user_id, email) = match row {
        Some(r) => r,
        None => {
            return Err(ApiError::Unauthorized(
                "refresh token is no longer valid".into(),
            ))
        }
    };

    // Rotation: consume the used token before issuing the replacement.
    sqlx::query("DELETE FROM refresh_tokens WHERE id = $1")
        .bind(token_id)
        .execute(&state.db)
        .await?;

    tracing::info!(user_id = %user_id, "refresh token rotated");
    Ok(Json(issue_pair(&state, user_id, &email).await?))
}

/// Phase 2: logout - revokes the refresh token immediately.
pub async fn logout(
    State(state): State<AppState>,
    Json(req): Json<RefreshRequest>,
) -> ApiResult<StatusCode> {
    let affected = sqlx::query("DELETE FROM refresh_tokens WHERE token_hash = $1")
        .bind(hash_refresh_token(&req.refresh_token))
        .execute(&state.db)
        .await?
        .rows_affected();

    tracing::info!(revoked = affected, "refresh token revoked");
    Ok(StatusCode::NO_CONTENT)
}
