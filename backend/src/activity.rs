use serde_json::json;
use uuid::Uuid;

use crate::events;
use crate::state::AppState;

/// Appends one row to the audit trail shown on the Activity History screen and
/// pushes it to any open dashboard.
///
/// The write is best-effort on purpose: recording that something happened must
/// never be able to fail the action itself. Failures are logged, not raised.
pub async fn record(state: &AppState, user_id: Uuid, action: &str, target: &str, result: &str) {
    let (id, created_at) = match insert(state, user_id, action, target, result).await {
        Ok(row) => row,
        Err(err) => {
            tracing::warn!(user_id = %user_id, "activity write failed: {err}");
            return;
        }
    };
    announce(state, user_id, id, created_at, action, target, result);
}

/// Writes one row and returns its id and timestamp. Used by [`record`] and by
/// `POST /api/v1/activity`, which reports the failure to the caller instead of
/// swallowing it.
pub async fn insert(
    state: &AppState,
    user_id: Uuid,
    action: &str,
    target: &str,
    result: &str,
) -> Result<(Uuid, chrono::DateTime<chrono::Utc>), sqlx::Error> {
    sqlx::query_as::<_, (Uuid, chrono::DateTime<chrono::Utc>)>(
        "INSERT INTO activity (id, user_id, action, target, result) \
         VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(action)
    .bind(target)
    .bind(result)
    .fetch_one(&state.db)
    .await
}

/// Pushes a freshly written row to any open dashboard.
pub fn announce(
    state: &AppState,
    user_id: Uuid,
    id: Uuid,
    created_at: chrono::DateTime<chrono::Utc>,
    action: &str,
    target: &str,
    result: &str,
) {
    events::emit(
        &state.events,
        user_id,
        "activity.created",
        &json!({
            "id": id,
            "action": action,
            "target": target,
            "actor": "You",
            "result": result,
            "created_at": created_at,
        }),
    );
}
