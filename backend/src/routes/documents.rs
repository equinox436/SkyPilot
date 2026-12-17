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
struct DocumentRow {
    id: Uuid,
    title: String,
    kind: String,
    content: String,
    bytes: i32,
    task_id: Option<Uuid>,
    task_prompt: Option<String>,
    created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Serialize)]
pub struct DocumentOut {
    pub id: Uuid,
    pub title: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content: Option<String>,
    pub bytes: i32,
    pub task_id: Option<Uuid>,
    pub task: Option<String>,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateDocument {
    pub title: String,
    #[serde(default = "default_kind")]
    pub kind: String,
    #[serde(default)]
    pub content: String,
    pub task_id: Option<Uuid>,
}

fn default_kind() -> String {
    "Markdown".into()
}

const SELECT: &str = "SELECT d.id, d.title, d.kind, d.content, \
                      octet_length(d.content)::int AS bytes, d.task_id, \
                      t.prompt AS task_prompt, d.created_at \
                      FROM documents d LEFT JOIN tasks t ON t.id = d.task_id";

/// GET /api/v1/documents - list without bodies; open fetches one by id.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<DocumentOut>>> {
    let rows = sqlx::query_as::<_, DocumentRow>(&format!(
        "{SELECT} WHERE d.user_id = $1 ORDER BY d.created_at DESC LIMIT 500"
    ))
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(rows.into_iter().map(|r| to_out(r, false)).collect()))
}

/// GET /api/v1/documents/{id} - includes the body for the preview.
pub async fn get_one(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<DocumentOut>> {
    let row =
        sqlx::query_as::<_, DocumentRow>(&format!("{SELECT} WHERE d.id = $1 AND d.user_id = $2"))
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::NotFound("document not found".into()))?;

    Ok(Json(to_out(row, true)))
}

/// POST /api/v1/documents - record a file an agent produced.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(payload): Json<CreateDocument>,
) -> ApiResult<(StatusCode, Json<DocumentOut>)> {
    let title = payload.title.trim();
    if title.is_empty() || title.len() > 200 {
        return Err(ApiError::BadRequest(
            "title must be 1-200 characters".into(),
        ));
    }
    if !matches!(payload.kind.as_str(), "Markdown" | "CSV" | "PDF" | "Text") {
        return Err(ApiError::BadRequest("unsupported document type".into()));
    }
    if payload.content.len() > 1_000_000 {
        return Err(ApiError::BadRequest("document is too large".into()));
    }

    // The source task, when given, must belong to this user.
    if let Some(task_id) = payload.task_id {
        let owned: Option<Uuid> =
            sqlx::query_scalar("SELECT id FROM tasks WHERE id = $1 AND user_id = $2")
                .bind(task_id)
                .bind(claims.sub)
                .fetch_optional(&state.db)
                .await?;
        if owned.is_none() {
            return Err(ApiError::NotFound("task not found".into()));
        }
    }

    let id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO documents (id, user_id, title, kind, content, task_id) \
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(id)
    .bind(claims.sub)
    .bind(title)
    .bind(&payload.kind)
    .bind(&payload.content)
    .bind(payload.task_id)
    .execute(&state.db)
    .await?;

    activity::record(&state, claims.sub, "Saved file", title, "approved").await;

    let row =
        sqlx::query_as::<_, DocumentRow>(&format!("{SELECT} WHERE d.id = $1 AND d.user_id = $2"))
            .bind(id)
            .bind(claims.sub)
            .fetch_one(&state.db)
            .await?;

    let out = to_out(row, true);
    crate::events::emit(&state.events, claims.sub, "document.created", &out);
    Ok((StatusCode::CREATED, Json(out)))
}

/// DELETE /api/v1/documents/{id}
pub async fn destroy(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let row =
        sqlx::query_as::<_, DocumentRow>(&format!("{SELECT} WHERE d.id = $1 AND d.user_id = $2"))
            .bind(id)
            .bind(claims.sub)
            .fetch_optional(&state.db)
            .await?
            .ok_or_else(|| ApiError::NotFound("document not found".into()))?;

    sqlx::query("DELETE FROM documents WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(claims.sub)
        .execute(&state.db)
        .await?;

    activity::record(&state, claims.sub, "Deleted file", &row.title, "denied").await;
    crate::events::emit(
        &state.events,
        claims.sub,
        "document.deleted",
        &serde_json::json!({ "id": id }),
    );
    Ok(StatusCode::NO_CONTENT)
}

fn to_out(row: DocumentRow, with_content: bool) -> DocumentOut {
    DocumentOut {
        id: row.id,
        title: row.title,
        kind: row.kind,
        content: if with_content {
            Some(row.content)
        } else {
            None
        },
        bytes: row.bytes,
        task_id: row.task_id,
        task: row.task_prompt,
        created_at: row.created_at,
    }
}
