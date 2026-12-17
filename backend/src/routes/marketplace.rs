use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::routes::agents::AgentOut;
use crate::state::AppState;

#[derive(Debug, FromRow)]
struct TemplateRow {
    slug: String,
    name: String,
    role: String,
    description: String,
    provider: String,
    step_limit: i32,
    tools: Vec<String>,
    installs: i32,
    installed: bool,
}

#[derive(Debug, Serialize)]
pub struct MarketplaceOut {
    pub slug: String,
    pub name: String,
    pub role: String,
    pub description: String,
    pub provider: String,
    pub step_limit: i32,
    pub tools: Vec<String>,
    pub installs: i32,
    pub installed: bool,
}

/// Install takes no meaningful body; an empty or missing JSON object is fine.
#[derive(Debug, Deserialize)]
pub struct NoBody {}

/// GET /api/v1/marketplace - global templates plus this user's install state.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<MarketplaceOut>>> {
    let rows = sqlx::query_as::<_, TemplateRow>(
        "SELECT m.slug, m.name, m.role, m.description, m.provider, m.step_limit, \
                m.tools, m.installs, (i.user_id IS NOT NULL) AS installed \
         FROM marketplace_items m \
         LEFT JOIN marketplace_installs i ON i.slug = m.slug AND i.user_id = $1 \
         ORDER BY m.installs DESC, m.name",
    )
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(
        rows.into_iter()
            .map(|r| MarketplaceOut {
                slug: r.slug,
                name: r.name,
                role: r.role,
                description: r.description,
                provider: r.provider,
                step_limit: r.step_limit,
                tools: r.tools,
                installs: r.installs,
                installed: r.installed,
            })
            .collect(),
    ))
}

/// POST /api/v1/marketplace/{slug}/install - clone a template into My Agents.
pub async fn install(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(slug): Path<String>,
    body: Option<Json<NoBody>>,
) -> ApiResult<(StatusCode, Json<AgentOut>)> {
    let _ = body;
    let mut tx = state.db.begin().await?;

    let template = sqlx::query_as::<_, TemplateRow>(
        "SELECT slug, name, role, description, provider, step_limit, tools, installs, \
                false AS installed \
         FROM marketplace_items WHERE slug = $1",
    )
    .bind(&slug)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::NotFound("template not found".into()))?;

    let already: Option<String> = sqlx::query_scalar(
        "SELECT slug FROM marketplace_installs WHERE user_id = $1 AND slug = $2",
    )
    .bind(claims.sub)
    .bind(&slug)
    .fetch_optional(&mut *tx)
    .await?;
    if already.is_some() {
        return Err(ApiError::Conflict("template already installed".into()));
    }

    let agent_id = Uuid::new_v4();
    let row = sqlx::query_as::<_, (Uuid, chrono::DateTime<chrono::Utc>)>(
        "INSERT INTO agents (id, user_id, name, role, instructions, provider, step_limit) \
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, created_at",
    )
    .bind(agent_id)
    .bind(claims.sub)
    .bind(&template.name)
    .bind(&template.role)
    .bind(&template.description)
    .bind(&template.provider)
    .bind(template.step_limit)
    .fetch_one(&mut *tx)
    .await?;

    for tool in &template.tools {
        sqlx::query(
            "INSERT INTO agent_tools (id, agent_id, tool_name) VALUES ($1, $2, $3) \
             ON CONFLICT (agent_id, tool_name) DO NOTHING",
        )
        .bind(Uuid::new_v4())
        .bind(agent_id)
        .bind(tool)
        .execute(&mut *tx)
        .await?;
    }

    sqlx::query("INSERT INTO marketplace_installs (user_id, slug) VALUES ($1, $2)")
        .bind(claims.sub)
        .bind(&slug)
        .execute(&mut *tx)
        .await?;

    sqlx::query("UPDATE marketplace_items SET installs = installs + 1 WHERE slug = $1")
        .bind(&slug)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;

    activity::record(
        &state,
        claims.sub,
        "Installed template",
        &template.name,
        "recorded",
    )
    .await;

    let mut tools = template.tools;
    tools.sort();

    let out = AgentOut {
        id: row.0,
        name: template.name,
        role: template.role,
        instructions: template.description,
        provider: template.provider,
        step_limit: template.step_limit,
        tools,
        created_at: row.1,
    };
    crate::events::emit(&state.events, claims.sub, "agent.created", &out);

    tracing::info!(slug = %slug, user_id = %claims.sub, "template installed");
    Ok((StatusCode::CREATED, Json(out)))
}
