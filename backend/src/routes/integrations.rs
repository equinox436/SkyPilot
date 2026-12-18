//! Connected services: one shared catalog plus the connections each account
//! has made. There are no credentials in this MVP — a connection records the
//! account label the card shows, never a secret.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::state::AppState;

/// Every provider, with the caller's connection joined on top. Providers with
/// no row for this user come back with `account = NULL`.
const CATALOG: &str = "SELECT p.slug, p.name, p.description, i.account, i.connected_at \
                       FROM integration_providers p \
                       LEFT JOIN integrations i ON i.provider_id = p.slug AND i.user_id = $1 \
                       ORDER BY p.sort_order, p.name";

#[derive(Debug, FromRow)]
struct IntegrationRow {
    slug: String,
    name: String,
    description: String,
    account: Option<String>,
    connected_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Serialize)]
pub struct IntegrationOut {
    pub id: String,
    pub name: String,
    pub desc: String,
    pub connected: bool,
    pub account: Option<String>,
    pub connected_at: Option<DateTime<Utc>>,
}

fn to_out(row: IntegrationRow) -> IntegrationOut {
    IntegrationOut {
        connected: row.account.is_some(),
        id: row.slug,
        name: row.name,
        desc: row.description,
        account: row.account,
        connected_at: row.connected_at,
    }
}

async fn items_for(state: &AppState, user_id: Uuid) -> ApiResult<Vec<IntegrationOut>> {
    let rows = sqlx::query_as::<_, IntegrationRow>(CATALOG)
        .bind(user_id)
        .fetch_all(&state.db)
        .await?;

    Ok(rows.into_iter().map(to_out).collect())
}

/// Loads one catalog entry as this account sees it.
async fn load(state: &AppState, user_id: Uuid, id: &str) -> ApiResult<IntegrationOut> {
    items_for(state, user_id)
        .await?
        .into_iter()
        .find(|item| item.id == id)
        .ok_or_else(|| ApiError::NotFound("integration not found".into()))
}

/// GET /api/v1/integrations - the catalog, with this account's connections.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<IntegrationOut>>> {
    Ok(Json(items_for(&state, claims.sub).await?))
}

#[derive(Debug, Deserialize)]
pub struct ConnectBody {
    pub account: String,
}

/// POST /api/v1/integrations/{id}/connect - record an account as connected.
pub async fn connect(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<String>,
    Json(payload): Json<ConnectBody>,
) -> ApiResult<(StatusCode, Json<IntegrationOut>)> {
    let account = payload.account.trim();
    if account.is_empty() || account.len() > 120 {
        return Err(ApiError::BadRequest(
            "account must be 1-120 characters".into(),
        ));
    }

    // An unknown service is a 404, never a silent success.
    let known: Option<String> =
        sqlx::query_scalar("SELECT slug FROM integration_providers WHERE slug = $1")
            .bind(&id)
            .fetch_optional(&state.db)
            .await?;
    if known.is_none() {
        return Err(ApiError::NotFound("integration not found".into()));
    }

    // Connecting twice would overwrite the label the user chose.
    let existing: Option<String> = sqlx::query_scalar(
        "SELECT account FROM integrations WHERE user_id = $1 AND provider_id = $2",
    )
    .bind(claims.sub)
    .bind(&id)
    .fetch_optional(&state.db)
    .await?;
    if existing.is_some() {
        return Err(ApiError::Conflict("already connected".into()));
    }

    sqlx::query("INSERT INTO integrations (user_id, provider_id, account) VALUES ($1, $2, $3)")
        .bind(claims.sub)
        .bind(&id)
        .bind(account)
        .execute(&state.db)
        .await?;

    let item = load(&state, claims.sub, &id).await?;

    // `result` is constrained to approved|denied|recorded; the account label
    // rides along in the target so the trail says who was connected.
    let target = format!("{} ({account})", item.name);
    activity::record(
        &state,
        claims.sub,
        "Connected integration",
        &target,
        "recorded",
    )
    .await;
    crate::events::emit(&state.events, claims.sub, "integration.connected", &item);

    tracing::info!(provider = %id, "integration connected");
    Ok((StatusCode::CREATED, Json(item)))
}

/// DELETE /api/v1/integrations/{id} - drop this account's connection.
pub async fn disconnect(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<String>,
) -> ApiResult<StatusCode> {
    // Resolves the catalog entry first, so an unknown service is a 404 too.
    let item = load(&state, claims.sub, &id).await?;
    if !item.connected {
        return Err(ApiError::NotFound("integration is not connected".into()));
    }

    let result = sqlx::query("DELETE FROM integrations WHERE user_id = $1 AND provider_id = $2")
        .bind(claims.sub)
        .bind(&id)
        .execute(&state.db)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("integration is not connected".into()));
    }

    let target = format!(
        "{} ({})",
        item.name,
        item.account.as_deref().unwrap_or("unknown")
    );
    activity::record(
        &state,
        claims.sub,
        "Disconnected integration",
        &target,
        "recorded",
    )
    .await;
    crate::events::emit(
        &state.events,
        claims.sub,
        "integration.disconnected",
        &serde_json::json!({ "id": id }),
    );

    tracing::info!(provider = %id, "integration disconnected");
    Ok(StatusCode::NO_CONTENT)
}
