//! Saved workflows: a plan a user can re-run with one click, optionally on a
//! schedule the backend fires for them (`crate::scheduler`).

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::Json;
use chrono::{DateTime, Datelike, Duration, Local, NaiveTime, TimeZone, Utc, Weekday};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::auth::AuthUser;
use crate::error::{ApiError, ApiResult};
use crate::routes::tasks::{self, TaskOut};
use crate::state::AppState;

/// The schedules the product offers. Each has a fixed meaning, so the next
/// run can be computed without shipping a cron parser.
pub const SCHEDULES: [&str; 4] = [
    "Manual only",
    "Every Monday, 08:00",
    "Weekdays, 09:30",
    "Every 6 hours",
];

const MAX_STEPS: usize = 20;

#[derive(Debug, FromRow)]
struct WorkflowRow {
    id: Uuid,
    name: String,
    prompt: String,
    agent_id: Option<Uuid>,
    agent_name: Option<String>,
    schedule: String,
    steps: Vec<String>,
    last_run_at: Option<DateTime<Utc>>,
    next_run_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct WorkflowOut {
    pub id: Uuid,
    pub name: String,
    pub prompt: String,
    pub agent_id: Option<Uuid>,
    pub agent: Option<String>,
    pub schedule: String,
    pub steps: Vec<String>,
    pub last_run_at: Option<DateTime<Utc>>,
    pub next_run_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

const WORKFLOW_SELECT: &str = "SELECT w.id, w.name, w.prompt, w.agent_id, a.name AS agent_name, \
                               w.schedule, w.steps, w.last_run_at, w.next_run_at, w.created_at \
                               FROM workflows w \
                               LEFT JOIN agents a ON a.id = w.agent_id AND a.user_id = w.user_id";

fn to_out(row: WorkflowRow) -> WorkflowOut {
    WorkflowOut {
        id: row.id,
        name: row.name,
        prompt: row.prompt,
        agent_id: row.agent_id,
        agent: row.agent_name,
        schedule: row.schedule,
        steps: row.steps,
        last_run_at: row.last_run_at,
        next_run_at: row.next_run_at,
        created_at: row.created_at,
    }
}

/// Loads one workflow for its owner; `None` for a missing or foreign row.
pub(crate) async fn load(
    state: &AppState,
    user_id: Uuid,
    id: Uuid,
) -> ApiResult<Option<WorkflowOut>> {
    let row = sqlx::query_as::<_, WorkflowRow>(&format!(
        "{WORKFLOW_SELECT} WHERE w.id = $1 AND w.user_id = $2"
    ))
    .bind(id)
    .bind(user_id)
    .fetch_optional(&state.db)
    .await?;

    Ok(row.map(to_out))
}

/// GET /api/v1/workflows - the signed-in user's saved plans, newest first.
pub async fn list(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
) -> ApiResult<Json<Vec<WorkflowOut>>> {
    let rows = sqlx::query_as::<_, WorkflowRow>(&format!(
        "{WORKFLOW_SELECT} WHERE w.user_id = $1 ORDER BY w.created_at DESC"
    ))
    .bind(claims.sub)
    .fetch_all(&state.db)
    .await?;

    Ok(Json(rows.into_iter().map(to_out).collect()))
}

/// GET /api/v1/workflows/{id} - one workflow; 404 if it belongs to someone else.
pub async fn get_one(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<Json<WorkflowOut>> {
    load(&state, claims.sub, id)
        .await?
        .map(Json)
        .ok_or_else(|| ApiError::NotFound("workflow not found".into()))
}

#[derive(Debug, Deserialize)]
pub struct CreateWorkflow {
    pub name: String,
    pub prompt: String,
    pub agent_id: Option<Uuid>,
    pub schedule: Option<String>,
    pub steps: Option<Vec<String>>,
}

impl CreateWorkflow {
    fn validate(&self) -> ApiResult<()> {
        if self.name.trim().is_empty() || self.name.trim().len() > 80 {
            return Err(ApiError::BadRequest("name must be 1-80 characters".into()));
        }
        if self.prompt.trim().is_empty() || self.prompt.len() > 2000 {
            return Err(ApiError::BadRequest(
                "prompt must be 1-2000 characters".into(),
            ));
        }
        if let Some(schedule) = &self.schedule {
            if !SCHEDULES.contains(&schedule.as_str()) {
                return Err(ApiError::BadRequest(format!(
                    "schedule must be one of {}",
                    SCHEDULES.join(", ")
                )));
            }
        }
        if let Some(steps) = &self.steps {
            if steps.len() > MAX_STEPS {
                return Err(ApiError::BadRequest(format!(
                    "a workflow may hold at most {MAX_STEPS} steps"
                )));
            }
            if steps
                .iter()
                .any(|step| step.trim().is_empty() || step.len() > 200)
            {
                return Err(ApiError::BadRequest(
                    "each step must be 1-200 characters".into(),
                ));
            }
        }
        Ok(())
    }

    fn steps(&self) -> Vec<String> {
        match &self.steps {
            Some(steps) if !steps.is_empty() => {
                steps.iter().map(|step| step.trim().to_string()).collect()
            }
            // A saved plan always shows at least the instruction it re-runs.
            _ => vec!["Run the saved instruction".into()],
        }
    }
}

/// POST /api/v1/workflows - save a plan, optionally on a schedule.
pub async fn create(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Json(payload): Json<CreateWorkflow>,
) -> ApiResult<(StatusCode, Json<WorkflowOut>)> {
    payload.validate()?;

    // The agent must be the caller's: a workflow is not a way to borrow one.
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

    let schedule = payload
        .schedule
        .clone()
        .unwrap_or_else(|| SCHEDULES[0].to_string());
    let next = next_run(&schedule, Utc::now());
    let id = Uuid::new_v4();

    sqlx::query(
        "INSERT INTO workflows (id, user_id, name, prompt, agent_id, schedule, steps, next_run_at) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(id)
    .bind(claims.sub)
    .bind(payload.name.trim())
    .bind(payload.prompt.trim())
    .bind(payload.agent_id)
    .bind(&schedule)
    .bind(payload.steps())
    .bind(next)
    .execute(&state.db)
    .await?;

    let workflow = load(&state, claims.sub, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("workflow not found".into()))?;

    activity::record(
        &state,
        claims.sub,
        "Saved workflow",
        &workflow.name,
        "recorded",
    )
    .await;
    crate::events::emit(&state.events, claims.sub, "workflow.created", &workflow);

    tracing::info!(workflow_id = %id, "workflow saved");
    Ok((StatusCode::CREATED, Json(workflow)))
}

/// POST /api/v1/workflows/{id}/run - queue the saved instruction as a task.
pub async fn run(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<(StatusCode, Json<TaskOut>)> {
    let workflow = load(&state, claims.sub, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("workflow not found".into()))?;

    let task_id = Uuid::new_v4();
    sqlx::query(
        "INSERT INTO tasks (id, user_id, agent_id, prompt, status) \
         VALUES ($1, $2, $3, $4, 'queued')",
    )
    .bind(task_id)
    .bind(claims.sub)
    .bind(workflow.agent_id)
    .bind(&workflow.prompt)
    .execute(&state.db)
    .await?;

    let now = Utc::now();
    let next = next_run(&workflow.schedule, now);
    sqlx::query(
        "UPDATE workflows SET last_run_at = $2, next_run_at = $3, updated_at = now() \
         WHERE id = $1 AND user_id = $4",
    )
    .bind(id)
    .bind(now)
    .bind(next)
    .bind(claims.sub)
    .execute(&state.db)
    .await?;

    let task = tasks::load_any(&state, task_id)
        .await?
        .ok_or_else(|| ApiError::NotFound("task not found".into()))?;

    let updated = WorkflowOut {
        last_run_at: Some(now),
        next_run_at: next,
        ..workflow
    };

    activity::record(
        &state,
        claims.sub,
        "Ran workflow",
        &updated.name,
        "recorded",
    )
    .await;
    crate::events::emit(&state.events, claims.sub, "task.created", &task);
    crate::events::emit(&state.events, claims.sub, "workflow.updated", &updated);

    tracing::info!(workflow_id = %id, task_id = %task_id, "workflow queued a task");
    Ok((StatusCode::CREATED, Json(task)))
}

/// DELETE /api/v1/workflows/{id} - forget a saved plan.
pub async fn destroy(
    State(state): State<AppState>,
    AuthUser(claims): AuthUser,
    Path(id): Path<Uuid>,
) -> ApiResult<StatusCode> {
    let workflow = load(&state, claims.sub, id)
        .await?
        .ok_or_else(|| ApiError::NotFound("workflow not found".into()))?;

    let result = sqlx::query("DELETE FROM workflows WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(claims.sub)
        .execute(&state.db)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("workflow not found".into()));
    }

    activity::record(
        &state,
        claims.sub,
        "Deleted workflow",
        &workflow.name,
        "recorded",
    )
    .await;
    crate::events::emit(
        &state.events,
        claims.sub,
        "workflow.deleted",
        &serde_json::json!({ "id": id }),
    );

    Ok(StatusCode::NO_CONTENT)
}

/// When a workflow on this schedule should run next, relative to `after`.
/// `None` means it only runs when somebody clicks Run.
pub fn next_run(schedule: &str, after: DateTime<Utc>) -> Option<DateTime<Utc>> {
    match schedule {
        "Every 6 hours" => Some(after + Duration::hours(6)),
        "Every Monday, 08:00" => next_at(after, 8, 0, &[Weekday::Mon]),
        "Weekdays, 09:30" => next_at(
            after,
            9,
            30,
            &[
                Weekday::Mon,
                Weekday::Tue,
                Weekday::Wed,
                Weekday::Thu,
                Weekday::Fri,
            ],
        ),
        _ => None,
    }
}

/// The first moment after `after` that lands on one of `days` at `hour:minute`
/// in the server's local time zone.
fn next_at(
    after: DateTime<Utc>,
    hour: u32,
    minute: u32,
    days: &[Weekday],
) -> Option<DateTime<Utc>> {
    let local = after.with_timezone(&Local);
    let today = local.date_naive();
    let time = NaiveTime::from_hms_opt(hour, minute, 0)?;

    for offset in 0..=7 {
        let date = today + Duration::days(offset);
        if !days.contains(&date.weekday()) {
            continue;
        }
        let Some(candidate) = Local.from_local_datetime(&date.and_time(time)).earliest() else {
            continue;
        };
        let candidate = candidate.with_timezone(&Utc);
        if candidate > after {
            return Some(candidate);
        }
    }

    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Timelike;

    #[test]
    fn manual_schedules_never_fire_on_their_own() {
        let now = Utc::now();
        assert!(next_run("Manual only", now).is_none());
        assert!(next_run("whatever the user typed", now).is_none());
    }

    #[test]
    fn every_six_hours_is_six_hours_later() {
        let after = Utc::with_ymd_and_hms(&Utc, 2026, 12, 17, 9, 0, 0).unwrap();
        assert_eq!(
            next_run("Every 6 hours", after),
            Some(after + Duration::hours(6))
        );
    }

    #[test]
    fn monday_schedule_lands_on_a_monday_at_eight() {
        // Wednesday night: the next run is the coming Monday morning.
        let after = Utc::with_ymd_and_hms(&Utc, 2026, 12, 16, 23, 0, 0).unwrap();
        let next = next_run("Every Monday, 08:00", after).expect("scheduled");
        let local = next.with_timezone(&Local);

        assert!(next > after);
        assert_eq!(local.weekday(), Weekday::Mon);
        assert_eq!(local.hour(), 8);
        assert_eq!(local.minute(), 0);
    }

    #[test]
    fn weekday_schedule_skips_the_weekend() {
        // Saturday morning: Sunday must be skipped, Monday is next.
        let after = Utc::with_ymd_and_hms(&Utc, 2026, 12, 19, 7, 0, 0).unwrap();
        let next = next_run("Weekdays, 09:30", after).expect("scheduled");
        let local = next.with_timezone(&Local);

        assert!(next > after);
        assert!(
            matches!(
                local.weekday(),
                Weekday::Mon | Weekday::Tue | Weekday::Wed | Weekday::Thu | Weekday::Fri
            ),
            "weekends are skipped, got {}",
            local.weekday()
        );
        assert_eq!(local.hour(), 9);
        assert_eq!(local.minute(), 30);
    }

    #[test]
    fn a_time_already_passed_today_moves_to_the_next_allowed_day() {
        // Local Wednesday 10:00 is past 09:30, so the next weekday run is
        // Thursday. Built in local time so the test does not depend on TZ.
        let after = Local
            .with_ymd_and_hms(2026, 12, 16, 10, 0, 0)
            .unwrap()
            .with_timezone(&Utc);
        let next = next_run("Weekdays, 09:30", after).expect("scheduled");
        let local = next.with_timezone(&Local);

        assert_eq!(
            local.date_naive(),
            (after + Duration::days(1))
                .with_timezone(&Local)
                .date_naive()
        );
        assert_eq!(local.hour(), 9);
        assert_eq!(local.minute(), 30);
    }
}
