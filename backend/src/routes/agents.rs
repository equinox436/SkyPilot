use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::FromRow;
use uuid::Uuid;

use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;

const ALLOWED_TOOLS: [&str; 4] = [
    "web_browsing",
    "document_writer",
    "file_access",
    "email_drafts",
];

#[derive(Debug, FromRow)]
pub struct AgentRow {
    pub id: Uuid,
    pub name: String,
    pub role: String,
    pub instructions: String,
    pub provider: String,
    pub step_limit: i32,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Serialize)]
pub struct AgentOut {
    pub id: Uuid,
    pub name: String,
    pub role: String,
    pub instructions: String,
    pub provider: String,
    pub step_limit: i32,
    pub tools: Vec<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct AgentPayload {
    pub name: String,
    pub role: String,
    #[serde(default)]
    pub instructions: String,
    #[serde(default = "default_provider")]
    pub provider: String,
    #[serde(default = "default_step_limit")]
    pub step_limit: i32,
    #[serde(default)]
    pub tools: Vec<String>,
}

fn default_provider() -> String {
    "Gemini API".into()
}

fn default_step_limit() -> i32 {
    20
}

impl AgentPayload {
    fn validate(&self) -> ApiResult<()> {
        let name = self.name.trim();
        if name.is_empty() || name.len() > 100 {
            return Err(ApiError::BadRequest(
                "agent name must be 1-100 characters".into(),
            ));
        }
        if self.role.trim().is_empty() {
            return Err(ApiError::BadRequest("agent role is required".into()));
        }
        if !(1..=100).contains(&self.step_limit) {
            return Err(ApiError::BadRequest("step limit must be 1-100".into()));
        }
        if self.tools.len() > 8 {
            return Err(ApiError::BadRequest(
                "an agent can have at most 8 tools".into(),
            ));
        }
        for tool in &self.tools {
            if !ALLOWED_TOOLS.contains(&tool.as_str()) {
                return Err(ApiError::BadRequest(format!("unknown tool: {tool}")));
            }
        }
        Ok(())
    }
}

async fn tools_for(state: &AppState, ids: &[Uuid]) -> ApiResult<Vec<(Uuid, String)>> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let rows = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT agent_id, tool_name FROM agent_tools WHERE agent_id = ANY($1)",
    )
    .bind(ids)
    .fetch_all(&state.db)
    .await?;
    Ok(rows)
}

fn to_out(row: AgentRow, all_tools: &[(Uuid, String)]) -> AgentOut {
    let mut tools: Vec<String> = all_tools
        .iter()
        .filter(|(agent_id, _)| *agent_id == row.id)
        .map(|(_, name)| name.clone())
        .collect();
    tools.sort();
    AgentOut {
        id: row.id,
        name: row.name,
        role: row.role,
        instructions: row.instructions,
        provider: row.provider,
        step_limit: row.step_limit,
        tools,
        created_at: row.created_at,
    }
}

/// GET /api/v1/agents - only the signed-in user's agents.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<AgentOut>>> {
    let rows = sqlx::query_as::<_, AgentRow>(
        "SELECT id, name, role, instructions, provider, step_limit, created_at \
         FROM agents WHERE user_id = $1 ORDER BY created_at DESC",
    )
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let all_tools = tools_for(&state, &ids).await?;
    Ok(Json(
        rows.into_iter().map(|r| to_out(r, &all_tools)).collect(),
    ))
}

/// POST /api/v1/agents - create an agent with its tools atomically.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(payload): Json<AgentPayload>,
) -> ApiResult<(StatusCode, Json<AgentOut>)> {
    payload.validate()?;
    let name = payload.name.trim().to_string();

    let mut tx = state.db.begin().await?;
    let row = sqlx::query_as::<_, AgentRow>(
        "INSERT INTO agents (id, user_id, name, role, instructions, provider, step_limit) \
         VALUES ($1, $2, $3, $4, $5, $6, $7) \
         RETURNING id, name, role, instructions, provider, step_limit, created_at",
    )
    .bind(Uuid::new_v4())
    .bind(claims.sub)
    .bind(&name)
    .bind(payload.role.trim())
    .bind(payload.instructions.trim())
    .bind(&payload.provider)
    .bind(payload.step_limit)
    .fetch_one(&mut *tx)
    .await?;

    for tool in &payload.tools {
        sqlx::query(
            "INSERT INTO agent_tools (id, agent_id, tool_name) VALUES ($1, $2, $3) \
             ON CONFLICT (agent_id, tool_name) DO NOTHING",
        )
        .bind(Uuid::new_v4())
        .bind(row.id)
        .bind(tool)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;

    tracing::info!(agent_id = %row.id, user_id = %claims.sub, "agent created");
    crate::activity::record(&state, claims.sub, "Agent created", &name, "recorded").await;
    let id = row.id;
    let tools: Vec<(Uuid, String)> = payload.tools.into_iter().map(|t| (id, t)).collect();
    let out = to_out(row, &tools);
    crate::events::emit(&state.events, claims.sub, "agent.created", &out);
    Ok((StatusCode::CREATED, Json(out)))
}

/// GET /api/v1/agents/{id}
pub async fn get_one(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<AgentOut>> {
    let row = sqlx::query_as::<_, AgentRow>(
        "SELECT id, name, role, instructions, provider, step_limit, created_at \
         FROM agents WHERE id = $1 AND user_id = $2",
    )
    .bind(id)
    .bind(claims.sub)
    .fetch_optional(&state.db)
    .await?
    .ok_or_else(|| ApiError::NotFound("agent not found".into()))?;

    let tools = tools_for(&state, &[row.id]).await?;
    Ok(Json(to_out(row, &tools)))
}

/// PATCH /api/v1/agents/{id} - full update of the editable fields.
pub async fn update(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
    Json(payload): Json<AgentPayload>,
) -> ApiResult<Json<AgentOut>> {
    payload.validate()?;
    let name = payload.name.trim().to_string();

    let mut tx = state.db.begin().await?;
    let row = sqlx::query_as::<_, AgentRow>(
        "UPDATE agents SET name = $3, role = $4, instructions = $5, provider = $6, \
         step_limit = $7, updated_at = now() \
         WHERE id = $1 AND user_id = $2 \
         RETURNING id, name, role, instructions, provider, step_limit, created_at",
    )
    .bind(id)
    .bind(claims.sub)
    .bind(&name)
    .bind(payload.role.trim())
    .bind(payload.instructions.trim())
    .bind(&payload.provider)
    .bind(payload.step_limit)
    .fetch_one(&mut *tx)
    .await?;

    // Replace the tool set with the submitted one.
    sqlx::query("DELETE FROM agent_tools WHERE agent_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    for tool in &payload.tools {
        sqlx::query(
            "INSERT INTO agent_tools (id, agent_id, tool_name) VALUES ($1, $2, $3) \
             ON CONFLICT (agent_id, tool_name) DO NOTHING",
        )
        .bind(Uuid::new_v4())
        .bind(id)
        .bind(tool)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;

    crate::activity::record(&state, claims.sub, "Agent updated", &name, "recorded").await;

    let tools = tools_for(&state, &[row.id]).await?;
    let out = to_out(row, &tools);
    crate::events::emit(&state.events, claims.sub, "agent.updated", &out);
    Ok(Json(out))
}

/// DELETE /api/v1/agents/{id} - 204 whether or not it existed for this user.
pub async fn destroy(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    // Read the name first so the audit row can name what disappeared.
    let name: Option<String> =
        sqlx::query_scalar("SELECT name FROM agents WHERE id = $1 AND user_id = $2")
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?;

    let Some(name) = name else {
        return Err(ApiError::NotFound("agent not found".into()));
    };

    let affected = sqlx::query("DELETE FROM agents WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(claims.sub)
        .execute(&state.db)
        .await?
        .rows_affected();

    if affected == 0 {
        return Err(ApiError::NotFound("agent not found".into()));
    }

    crate::activity::record(&state, claims.sub, "Agent deleted", &name, "denied").await;
    crate::events::emit(
        &state.events,
        claims.sub,
        "agent.deleted",
        &serde_json::json!({ "id": id, "name": name }),
    );
    tracing::info!(agent_id = %id, "agent deleted");
    Ok(StatusCode::NO_CONTENT)
}

/// Dashboard numbers derived from the real tables (Phase 3 exit criteria).
pub async fn summary(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Value>> {
    let row = sqlx::query_as::<_, (i32, i32, i32, i32, i32, i32)>(
        "SELECT \
           (SELECT count(*) FROM agents WHERE user_id = $1)::int, \
           (SELECT count(DISTINCT agent_id) FROM tasks WHERE user_id = $1 AND status = 'running')::int, \
           (SELECT count(*) FROM tasks WHERE user_id = $1 AND status = 'running')::int, \
           (SELECT count(*) FROM tasks WHERE user_id = $1 AND status = 'waiting')::int, \
           (SELECT count(*) FROM tasks WHERE user_id = $1 AND status = 'completed')::int, \
           (SELECT count(*) FROM tasks WHERE user_id = $1 AND status = 'failed')::int",
    )
    .bind(claims.sub)
    .fetch_one(&state.db)
    .await?;

    Ok(Json(json!({
        "active_agents": row.0,
        "agents_working": row.1,
        "running_tasks": row.2,
        "waiting_approval": row.3,
        "completed_tasks": row.4,
        "failed_tasks": row.5,
    })))
}
