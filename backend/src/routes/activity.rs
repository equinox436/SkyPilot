use axum::extract::{Query, State};
use axum::Json;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::ApiResult;
use crate::state::AppState;

#[derive(Debug, FromRow, Serialize)]
pub struct ActivityOut {
    pub id: Uuid,
    pub action: String,
    pub target: String,
    pub actor: String,
    pub result: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ListParams {
    /// Newest first; capped so one request cannot pull the whole table.
    pub limit: Option<i64>,
}

/// GET /api/v1/activity - the signed-in user's audit trail, newest first.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Query(params): Query<ListParams>,
) -> ApiResult<Json<Vec<ActivityOut>>> {
    let limit = params.limit.unwrap_or(100).clamp(1, 500);

    let rows = sqlx::query_as::<_, ActivityOut>(
        "SELECT id, action, target, actor, result, created_at \
         FROM activity WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2",
    )
    .bind(claims.sub)
    .bind(limit)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(rows))
}
