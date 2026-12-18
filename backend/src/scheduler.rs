//! Fires workflows whose schedule has come due.
//!
//! `next_run_at` lives in the database, so restarting the backend does not
//! lose a schedule, and due rows are claimed with `FOR UPDATE SKIP LOCKED`
//! so two processes cannot queue the same run twice.

use std::time::Duration;

use chrono::Utc;
use sqlx::FromRow;
use uuid::Uuid;

use crate::activity;
use crate::routes::tasks;
use crate::routes::workflows;
use crate::state::AppState;

/// How often the scheduler looks for due work.
const TICK: Duration = Duration::from_secs(30);

#[derive(Debug, FromRow)]
struct DueWorkflow {
    id: Uuid,
    user_id: Uuid,
    name: String,
    prompt: String,
    agent_id: Option<Uuid>,
    schedule: String,
}

/// Runs for the life of the process. The first tick fires immediately, so
/// anything that came due while the backend was down is picked up at boot.
pub fn spawn(state: AppState) {
    tokio::spawn(async move {
        let mut timer = tokio::time::interval(TICK);
        timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            timer.tick().await;
            if let Err(err) = tick(&state).await {
                tracing::warn!(error = %err, "workflow scheduler tick failed");
            }
        }
    });
}

/// Runs one scheduler tick: queue a task for every workflow whose
/// `next_run_at` has passed, then move each schedule forward.
///
/// Public so tests can drive a single tick deterministically instead of
/// waiting on the interval in [`spawn`].
pub async fn tick(state: &AppState) -> anyhow::Result<()> {
    let mut tx = state.db.begin().await?;
    let due = sqlx::query_as::<_, DueWorkflow>(
        "SELECT id, user_id, name, prompt, agent_id, schedule \
           FROM workflows \
          WHERE next_run_at <= now() \
          FOR UPDATE SKIP LOCKED",
    )
    .fetch_all(&mut *tx)
    .await?;

    if due.is_empty() {
        return Ok(());
    }

    let now = Utc::now();
    let mut queued = Vec::with_capacity(due.len());
    for workflow in &due {
        let task_id = Uuid::new_v4();
        sqlx::query(
            "INSERT INTO tasks (id, user_id, agent_id, prompt, status) \
             VALUES ($1, $2, $3, $4, 'queued')",
        )
        .bind(task_id)
        .bind(workflow.user_id)
        .bind(workflow.agent_id)
        .bind(&workflow.prompt)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            "UPDATE workflows SET last_run_at = $2, next_run_at = $3, updated_at = now() \
             WHERE id = $1",
        )
        .bind(workflow.id)
        .bind(now)
        .bind(workflows::next_run(&workflow.schedule, now))
        .execute(&mut *tx)
        .await?;

        queued.push((
            workflow.user_id,
            task_id,
            workflow.id,
            workflow.name.clone(),
        ));
    }
    tx.commit().await?;

    // Committed: announce it to the open dashboards and the audit trail.
    for (user_id, task_id, workflow_id, name) in queued {
        match tasks::load_any(state, task_id).await {
            Ok(Some(task)) => crate::events::emit(&state.events, user_id, "task.created", &task),
            Ok(None) => tracing::warn!(%task_id, "queued task vanished before its event"),
            Err(err) => tracing::warn!(%err, "could not reload the queued task"),
        }
        activity::record(state, user_id, "Ran workflow", &name, "recorded").await;
        if let Ok(Some(workflow)) = workflows::load(state, user_id, workflow_id).await {
            crate::events::emit(&state.events, user_id, "workflow.updated", &workflow);
        }
        tracing::info!(%workflow_id, %task_id, "scheduled workflow queued a task");
    }

    Ok(())
}
