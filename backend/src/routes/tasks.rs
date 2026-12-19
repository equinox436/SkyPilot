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
struct TaskRow {
    id: Uuid,
    prompt: String,
    status: String,
    agent_id: Option<Uuid>,
    agent_name: Option<String>,
    result: Option<String>,
    created_at: chrono::DateTime<chrono::Utc>,
    updated_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Serialize)]
pub struct TaskOut {
    pub id: Uuid,
    pub prompt: String,
    pub status: String,
    pub agent_id: Option<Uuid>,
    pub agent: Option<String>,
    /// Final answer written by the worker, once the task is done.
    pub result: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
    /// Last status change: the end of the execution span the dashboard's
    /// timeline draws (a task still in flight just keeps its `created_at`).
    pub updated_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateTask {
    pub prompt: String,
    pub agent_id: Option<Uuid>,
}

const TASK_SELECT: &str = "SELECT t.id, t.prompt, t.status, t.agent_id, a.name AS agent_name, \
                           t.result, t.created_at, t.updated_at FROM tasks t \
                           LEFT JOIN agents a ON a.id = t.agent_id AND a.user_id = t.user_id";

/// GET /api/v1/tasks - newest first, only this user's tasks.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<TaskOut>>> {
    let rows = sqlx::query_as::<_, TaskRow>(&format!(
        "{TASK_SELECT} WHERE t.user_id = $1 ORDER BY t.created_at DESC LIMIT 200"
    ))
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(rows.into_iter().map(to_out).collect()))
}

/// GET /api/v1/tasks/{id}
pub async fn get_one(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<TaskOut>> {
    let row =
        sqlx::query_as::<_, TaskRow>(&format!("{TASK_SELECT} WHERE t.id = $1 AND t.user_id = $2"))
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::NotFound("task not found".into()))?;

    Ok(Json(to_out(row)))
}

/// POST /api/v1/tasks - quick task input from the dashboard.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(payload): Json<CreateTask>,
) -> ApiResult<(StatusCode, Json<TaskOut>)> {
    let prompt = payload.prompt.trim();
    if prompt.is_empty() || prompt.len() > 4000 {
        return Err(ApiError::BadRequest(
            "task must be 1-4000 characters".into(),
        ));
    }

    // The agent must exist and belong to this user.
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

    let task_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO tasks (id, user_id, agent_id, prompt, status) VALUES ($1, $2, $3, $4, 'queued')",
    )
    .bind(task_id)
    .bind(claims.sub)
    .bind(payload.agent_id)
    .bind(prompt)
    .execute(&state.db)
    .await?;

    // Re-read with the join so the response carries the agent name.
    let row =
        sqlx::query_as::<_, TaskRow>(&format!("{TASK_SELECT} WHERE t.id = $1 AND t.user_id = $2"))
            .bind(task_id)
            .bind(claims.sub)
            .fetch_one(&state.db)
            .await?;

    // Keep the audit row short even when the prompt is long.
    let target: String = prompt.chars().take(96).collect();
    activity::record(&state, claims.sub, "Task queued", &target, "recorded").await;

    tracing::info!(task_id = %row.id, user_id = %claims.sub, "task created");
    let out = to_out(row);
    crate::events::emit(&state.events, claims.sub, "task.created", &out);
    Ok((StatusCode::CREATED, Json(out)))
}

#[derive(Debug, Deserialize)]
pub struct UpdateTask {
    pub status: String,
}

const STATUSES: [&str; 5] = ["queued", "running", "waiting", "completed", "failed"];

/// PATCH /api/v1/tasks/{id} - advance a task's status.
///
/// This is the hook the browser worker drives: it moves a task through
/// `queued → running → waiting/completed/failed` and every open dashboard sees
/// the change without reloading.
pub async fn update(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<UpdateTask>,
) -> ApiResult<Json<TaskOut>> {
    if !STATUSES.contains(&payload.status.as_str()) {
        return Err(ApiError::BadRequest(format!(
            "status must be one of {}",
            STATUSES.join(", ")
        )));
    }

    sqlx::query("UPDATE tasks SET status = $3, updated_at = now() WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(claims.sub)
        .bind(&payload.status)
        .execute(&state.db)
        .await?;

    // Re-read with the join so the response carries the agent name.
    let row =
        sqlx::query_as::<_, TaskRow>(&format!("{TASK_SELECT} WHERE t.id = $1 AND t.user_id = $2"))
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::NotFound("task not found".into()))?;

    let target: String = row.prompt.chars().take(96).collect();
    activity::record(
        &state,
        claims.sub,
        &format!("Task moved to {}", payload.status),
        &target,
        "recorded",
    )
    .await;

    let out = to_out(row);
    crate::events::emit(&state.events, claims.sub, "task.updated", &out);
    Ok(Json(out))
}

fn to_out(row: TaskRow) -> TaskOut {
    TaskOut {
        id: row.id,
        prompt: row.prompt,
        status: row.status,
        agent_id: row.agent_id,
        agent: row.agent_name,
        result: row.result,
        created_at: row.created_at,
        updated_at: row.updated_at,
    }
}

/// Loads a task by id alone — used by the worker, which acts for any account.
pub(crate) async fn load_any(state: &AppState, id: Uuid) -> ApiResult<Option<TaskOut>> {
    let row = sqlx::query_as::<_, TaskRow>(&format!("{TASK_SELECT} WHERE t.id = $1"))
        .bind(id)
        .fetch_optional(&state.db)
        .await?;

    Ok(row.map(to_out))
}

/// GET /api/v1/tasks/{id}/steps - the worker's narrated progress, oldest first.
pub async fn steps(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<Vec<crate::routes::worker::StepOut>>> {
    let owned: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM tasks WHERE id = $1 AND user_id = $2")
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?;
    if owned.is_none() {
        return Err(ApiError::NotFound("task not found".into()));
    }

    Ok(Json(crate::routes::worker::list_steps(&state, id).await?))
}
