use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;

#[derive(Debug, FromRow)]
struct MemoryRow {
    id: Uuid,
    content: String,
    agent_id: Option<Uuid>,
    agent_name: Option<String>,
    created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Serialize)]
pub struct MemoryOut {
    pub id: Uuid,
    pub content: String,
    pub agent_id: Option<Uuid>,
    pub agent: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateMemory {
    pub content: String,
    pub agent_id: Option<Uuid>,
}

const SELECT: &str = "SELECT m.id, m.content, m.agent_id, a.name AS agent_name, m.created_at \
                      FROM memory m LEFT JOIN agents a ON a.id = m.agent_id";

/// GET /api/v1/memory - what the agents remember, newest first.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<MemoryOut>>> {
    let rows = sqlx::query_as::<_, MemoryRow>(&format!(
        "{SELECT} WHERE m.user_id = $1 ORDER BY m.created_at DESC LIMIT 500"
    ))
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(rows.into_iter().map(to_out).collect()))
}

/// POST /api/v1/memory - store a note, optionally owned by one agent.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(payload): Json<CreateMemory>,
) -> ApiResult<(StatusCode, Json<MemoryOut>)> {
    let content = payload.content.trim();
    if content.is_empty() || content.len() > 2000 {
        return Err(ApiError::BadRequest(
            "memory must be 1-2000 characters".into(),
        ));
    }

    if let Some(agent_id) = payload.agent_id {
        let owned: Option<Uuid> =
            sqlx::query_scalar("SELECT id FROM agents WHERE id = $1 AND user_id = $2")
                .bind(agent_id)
                .bind(claims.sub)
                .fetch_optional(&state.db)
                .await?;
        if owned.is_none() {
            return Err(ApiError::NotFound("agent not found".into()));
        }
    }

    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO memory (id, user_id, agent_id, content) VALUES ($1, $2, $3, $4)")
        .bind(id)
        .bind(claims.sub)
        .bind(payload.agent_id)
        .bind(content)
        .execute(&state.db)
        .await?;

    activity::record(&state, claims.sub, "Stored memory", content, "recorded").await;

    let row =
        sqlx::query_as::<_, MemoryRow>(&format!("{SELECT} WHERE m.id = $1 AND m.user_id = $2"))
            .bind(id)
            .bind(claims.sub)
            .fetch_one(&state.db)
            .await?;

    let out = to_out(row);
    crate::events::emit(&state.events, claims.sub, "memory.created", &out);
    Ok((StatusCode::CREATED, Json(out)))
}

/// DELETE /api/v1/memory/{id} - forget one entry.
pub async fn destroy(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let affected = sqlx::query("DELETE FROM memory WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(claims.sub)
        .execute(&state.db)
        .await?
        .rows_affected();

    if affected == 0 {
        return Err(ApiError::NotFound("memory not found".into()));
    }

    activity::record(&state, claims.sub, "Forgot memory", "", "recorded").await;
    crate::events::emit(
        &state.events,
        claims.sub,
        "memory.deleted",
        &serde_json::json!({ "id": id }),
    );
    Ok(StatusCode::NO_CONTENT)
}

fn to_out(row: MemoryRow) -> MemoryOut {
    MemoryOut {
        id: row.id,
        content: row.content,
        agent_id: row.agent_id,
        agent: row.agent_name,
        created_at: row.created_at,
    }
}
