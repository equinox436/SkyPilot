//! Worker-facing API (Phase 7): claim a task, narrate progress, finish it.
//!
//! These endpoints authenticate with the shared worker secret rather than a
//! user JWT — the worker runs outside any browser session and acts for
//! whichever account queued the task. Every call also refreshes the heartbeat
//! the dashboard uses to show whether a worker is online.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::routes::tasks::{load_any, TaskOut};
use crate::state::AppState;
use crate::worker::WorkerUser;

/// One narrated line of task progress.
#[derive(Debug, FromRow, Serialize)]
pub struct StepOut {
    pub id: Uuid,
    pub task_id: Uuid,
    /// Owner of the task; used to route the live event, never serialised.
    #[serde(skip)]
    pub user_id: Uuid,
    pub seq: i32,
    pub kind: String,
    pub message: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct NewStep {
    pub kind: Option<String>,
    pub message: String,
}

const KINDS: [&str; 4] = ["log", "browser", "result", "error"];

/// Agent context handed to the worker so it can act like the configured agent.
#[derive(Debug, Serialize)]
pub struct AgentWork {
    pub name: String,
    pub instructions: String,
    pub tools: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ClaimOut {
    pub task: TaskOut,
    pub agent: Option<AgentWork>,
}

#[derive(Debug, Serialize)]
pub struct WorkerStatus {
    pub online: bool,
}

pub fn router() -> axum::Router<AppState> {
    axum::Router::new()
        .route("/status", axum::routing::get(status))
        .route("/tasks/claim", axum::routing::post(claim))
        .route("/tasks/{id}/steps", axum::routing::post(append_step))
        .route("/tasks/{id}/finish", axum::routing::post(finish))
}

/// POST /api/v1/worker/tasks/claim - take the oldest queued task.
///
/// The claim is a single conditional UPDATE, so two workers racing for the
/// same row cannot both win: the loser's UPDATE matches no rows.
pub async fn claim(
    State(state): State<AppState>,
    WorkerUser: WorkerUser,
) -> ApiResult<(StatusCode, Json<ClaimOut>)> {
    let claimed = sqlx::query_as::<_, (Uuid, Uuid)>(
        "UPDATE tasks
            SET status = 'running', updated_at = now()
          WHERE id = (
                SELECT id FROM tasks
                 WHERE status = 'queued'
                 ORDER BY created_at ASC
                 LIMIT 1
                 FOR UPDATE SKIP LOCKED
          )
        RETURNING id, user_id",
    )
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| ApiError::NotFound("no queued tasks".into()))?;

    let (task_id, user_id) = claimed;
    let task = load_any(&state, task_id)
        .await?
        .ok_or_else(|| ApiError::NotFound("task not found".into()))?;
    let agent = load_work(&state, task.agent_id).await?;

    let target: String = task.prompt.chars().take(96).collect();
    activity::record(&state, user_id, "Task started", &target, "recorded").await;
    crate::events::emit(&state.events, user_id, "task.updated", &task);

    tracing::info!(task_id = %task_id, "worker claimed task");
    Ok((StatusCode::CREATED, Json(ClaimOut { task, agent })))
}

/// POST /api/v1/worker/tasks/{id}/steps - append one progress line.
pub async fn append_step(
    State(state): State<AppState>,
    WorkerUser: WorkerUser,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<NewStep>,
) -> ApiResult<(StatusCode, Json<StepOut>)> {
    let kind = payload.kind.as_deref().unwrap_or("log");
    if !KINDS.contains(&kind) {
        return Err(ApiError::BadRequest(format!(
            "kind must be one of {}",
            KINDS.join(", ")
        )));
    }

    let message = payload.message.trim();
    if message.is_empty() || message.len() > 2000 {
        return Err(ApiError::BadRequest(
            "step message must be 1-2000 characters".into(),
        ));
    }

    // The sequence is computed in SQL so concurrent writers cannot collide
    // silently; the UNIQUE (task_id, seq) constraint backs it up.
    let row = sqlx::query_as::<_, StepOut>(
        "INSERT INTO task_steps (id, task_id, user_id, seq, kind, message)
         SELECT $1, t.id, t.user_id, COALESCE(MAX(s.seq), 0) + 1, $3, $4
           FROM tasks t
           LEFT JOIN task_steps s ON s.task_id = t.id
          WHERE t.id = $2
          GROUP BY t.id, t.user_id
         RETURNING id, task_id, user_id, seq, kind, message, created_at",
    )
    .bind(Uuid::new_v4())
    .bind(task_id)
    .bind(kind)
    .bind(message)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| ApiError::NotFound("task not found".into()))?;

    crate::events::emit(&state.events, row.user_id, "task.step", &row);
    Ok((StatusCode::CREATED, Json(row)))
}

#[derive(Debug, Deserialize)]
pub struct FinishTask {
    pub status: String,
    pub result: Option<String>,
}

/// Statuses a worker may end a task in. `queued`/`running` are not allowed:
/// only the claim endpoint may start work.
const FINISHABLE: [&str; 3] = ["waiting", "completed", "failed"];

/// POST /api/v1/worker/tasks/{id}/finish - record the outcome.
pub async fn finish(
    State(state): State<AppState>,
    WorkerUser: WorkerUser,
    Path(task_id): Path<Uuid>,
    Json(payload): Json<FinishTask>,
) -> ApiResult<Json<TaskOut>> {
    if !FINISHABLE.contains(&payload.status.as_str()) {
        return Err(ApiError::BadRequest(format!(
            "status must be one of {}",
            FINISHABLE.join(", ")
        )));
    }

    let result = payload
        .result
        .as_deref()
        .map(str::trim)
        .filter(|text| !text.is_empty());
    if result.is_some_and(|text| text.len() > 8000) {
        return Err(ApiError::BadRequest(
            "result must be under 8000 characters".into(),
        ));
    }

    let user_id = sqlx::query_scalar::<_, Uuid>(
        "UPDATE tasks
            SET status = $2, result = $3, updated_at = now()
          WHERE id = $1
        RETURNING user_id",
    )
    .bind(task_id)
    .bind(&payload.status)
    .bind(result)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| ApiError::NotFound("task not found".into()))?;

    let task = load_any(&state, task_id)
        .await?
        .ok_or_else(|| ApiError::NotFound("task not found".into()))?;

    let action = match payload.status.as_str() {
        "completed" => "Task completed",
        "failed" => "Task failed",
        _ => "Task waiting for approval",
    };
    let target: String = task.prompt.chars().take(96).collect();
    let outcome = if payload.status == "failed" {
        "denied"
    } else {
        "recorded"
    };
    activity::record(&state, user_id, action, &target, outcome).await;
    crate::events::emit(&state.events, user_id, "task.updated", &task);

    tracing::info!(task_id = %task_id, status = %payload.status, "worker finished task");
    Ok(Json(task))
}

/// GET /api/v1/worker/status - is a worker checking in? (dashboard sidebar)
pub async fn status(
    State(state): State<AppState>,
    AuthUser(_claims): AuthUser,
) -> ApiResult<Json<WorkerStatus>> {
    Ok(Json(WorkerStatus {
        online: state.worker_online(),
    }))
}

/// Steps of one task, newest last. Used by the dashboard's live timeline.
pub async fn list_steps(state: &AppState, task_id: Uuid) -> ApiResult<Vec<StepOut>> {
    let rows = sqlx::query_as::<_, StepOut>(
        "SELECT id, task_id, user_id, seq, kind, message, created_at
           FROM task_steps
          WHERE task_id = $1
          ORDER BY seq ASC",
    )
    .bind(task_id)
    .fetch_all(&state.db)
    .await?;

    Ok(rows)
}

/// The agent's name, instructions and tool allow-list, if it still exists.
async fn load_work(state: &AppState, agent_id: Option<Uuid>) -> ApiResult<Option<AgentWork>> {
    let Some(id) = agent_id else {
        return Ok(None);
    };

    let row = sqlx::query_as::<_, (String, String, Vec<String>)>(
        "SELECT a.name,
                a.instructions,
                COALESCE(
                    array_agg(t.tool_name) FILTER (WHERE t.tool_name IS NOT NULL),
                    ARRAY[]::text[]
                )
           FROM agents a
           LEFT JOIN agent_tools t ON t.agent_id = a.id
          WHERE a.id = $1
          GROUP BY a.id",
    )
    .bind(id)
    .fetch_optional(&state.db)
    .await?;

    Ok(row.map(|(name, instructions, tools)| AgentWork {
        name,
        instructions,
        tools,
    }))
}
