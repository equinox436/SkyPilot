use axum::extract::State;
use axum::http::StatusCode;
use axum::Json;
use serde_json::json;

use crate::error::ApiResult;
use crate::state::AppState;

/// Liveness probe: no dependencies, always cheap.
pub async fn health() -> Json<serde_json::Value> {
    Json(json!({ "status": "ok" }))
}

/// Readiness probe: proves the backend can reach PostgreSQL.
/// This is the "one database-backed route" required by Phase 1 exit criteria.
pub async fn status(State(state): State<AppState>) -> ApiResult<Json<serde_json::Value>> {
    let one: i32 = sqlx::query_scalar("SELECT 1").fetch_one(&state.db).await?;
    Ok(Json(json!({
        "status": "ok",
        "database": if one == 1 { "connected" } else { "unexpected" },
    })))
}

pub async fn not_found() -> StatusCode {
    StatusCode::NOT_FOUND
}
