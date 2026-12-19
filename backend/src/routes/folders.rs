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

/// Approved folder access. `read` is read-only, `write` is read and write —
/// the two labels the Desktop Control screen shows.
#[derive(Debug, FromRow)]
struct FolderRow {
    id: Uuid,
    path: String,
    access: String,
    created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Serialize)]
pub struct FolderOut {
    pub id: Uuid,
    pub path: String,
    pub access: String,
    pub created_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreateFolder {
    pub path: String,
    #[serde(default = "default_access")]
    pub access: String,
}

fn default_access() -> String {
    "read".into()
}

const SELECT: &str = "SELECT id, path, access, created_at FROM folders";

/// GET /api/v1/folders - every folder this account approved, oldest first.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<FolderOut>>> {
    let rows = sqlx::query_as::<_, FolderRow>(&format!(
        "{SELECT} WHERE user_id = $1 ORDER BY created_at ASC, path ASC LIMIT 200"
    ))
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(rows.into_iter().map(to_out).collect()))
}

/// POST /api/v1/folders - approve one path for the desktop agent.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(payload): Json<CreateFolder>,
) -> ApiResult<(StatusCode, Json<FolderOut>)> {
    let path = payload.path.trim();
    if path.is_empty() || path.len() > 400 {
        return Err(ApiError::BadRequest("path must be 1-400 characters".into()));
    }
    if !matches!(payload.access.as_str(), "read" | "write") {
        return Err(ApiError::BadRequest("access must be read or write".into()));
    }

    let duplicate: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM folders WHERE user_id = $1 AND path = $2")
            .bind(claims.sub)
            .bind(path)
            .fetch_optional(&state.db)
            .await?;
    if duplicate.is_some() {
        return Err(ApiError::Conflict("folder already approved".into()));
    }

    let id = Uuid::new_v4();
    sqlx::query("INSERT INTO folders (id, user_id, path, access) VALUES ($1, $2, $3, $4)")
        .bind(id)
        .bind(claims.sub)
        .bind(path)
        .bind(&payload.access)
        .execute(&state.db)
        .await?;

    // Keep the audit row readable even for a long path.
    let target: String = path.chars().take(160).collect();
    activity::record(&state, claims.sub, "Approved folder", &target, "approved").await;

    let row = sqlx::query_as::<_, FolderRow>(&format!("{SELECT} WHERE id = $1 AND user_id = $2"))
        .bind(id)
        .bind(claims.sub)
        .fetch_one(&state.db)
        .await?;

    Ok((StatusCode::CREATED, Json(to_out(row))))
}

/// DELETE /api/v1/folders/{id} - revoke access to one folder.
pub async fn destroy(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let row = sqlx::query_as::<_, FolderRow>(&format!("{SELECT} WHERE id = $1 AND user_id = $2"))
        .bind(id)
        .bind(claims.sub)
        .fetch_optional(&state.db)
        .await?
        .ok_or_else(|| ApiError::NotFound("folder not found".into()))?;

    sqlx::query("DELETE FROM folders WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(claims.sub)
        .execute(&state.db)
        .await?;

    let target: String = row.path.chars().take(160).collect();
    activity::record(
        &state,
        claims.sub,
        "Removed folder access",
        &target,
        "recorded",
    )
    .await;
    Ok(StatusCode::NO_CONTENT)
}

fn to_out(row: FolderRow) -> FolderOut {
    FolderOut {
        id: row.id,
        path: row.path,
        access: row.access,
        created_at: row.created_at,
    }
}
