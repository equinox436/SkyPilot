use axum::extract::{Query, State};
use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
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

#[derive(Debug, Deserialize)]
pub struct CreateActivity {
    pub action: String,
    pub target: String,
    /// One of approved | denied | recorded, matching the table's CHECK.
    pub result: Option<String>,
}

/// POST /api/v1/activity - records an action the client performed itself.
///
/// Server-side events write their own rows; this endpoint exists for the
/// desktop app, which logs every screen, mouse and keyboard action so the
/// trail on the Activity History screen stays complete. Input is held to the
/// same limits the table enforces so a bad payload is a 400, not a 500.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(body): Json<CreateActivity>,
) -> ApiResult<(StatusCode, Json<ActivityOut>)> {
    let action = body.action.trim();
    let target = body.target.trim();
    if action.is_empty() || action.len() > 80 {
        return Err(ApiError::BadRequest(
            "action must be 1 to 80 characters".into(),
        ));
    }
    if target.len() > 200 {
        return Err(ApiError::BadRequest(
            "target must be 200 characters or fewer".into(),
        ));
    }
    let result = body.result.unwrap_or_else(|| "recorded".into());
    if !matches!(result.as_str(), "approved" | "denied" | "recorded") {
        return Err(ApiError::BadRequest(
            "result must be approved, denied or recorded".into(),
        ));
    }

    let (id, created_at) = activity::insert(&state, claims.sub, action, target, &result).await?;
    activity::announce(&state, claims.sub, id, created_at, action, target, &result);

    Ok((
        StatusCode::CREATED,
        Json(ActivityOut {
            id,
            action: action.to_string(),
            target: target.to_string(),
            actor: "You".to_string(),
            result,
            created_at,
        }),
    ))
}
