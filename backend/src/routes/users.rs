use axum::extract::State;
use axum::routing::get;
use axum::{Json, Router};
use serde::Serialize;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiResult;
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new().route("/me", get(me))
}

#[derive(Debug, Serialize)]
pub struct MeOut {
    pub id: Uuid,
    pub email: String,
    pub created_at: Option<chrono::DateTime<chrono::Utc>>,
}

/// Phase 2 protected route: unauthenticated calls are rejected with 401.
pub async fn me(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<MeOut>> {
    let row = sqlx::query_as::<_, (Uuid, String, chrono::DateTime<chrono::Utc>)>(
        "SELECT id, email, created_at FROM users WHERE id = $1",
    )
    .bind(claims.sub)
    .fetch_optional(&state.db)
    .await?;

    match row {
        Some((id, email, created_at)) => Ok(Json(MeOut {
            id,
            email,
            created_at: Some(created_at),
        })),
        None => Err(crate::error::ApiError::Unauthorized(
            "account no longer exists".into(),
        )),
    }
}
