use sqlx::PgPool;
use uuid::Uuid;

/// Appends one row to the audit trail shown on the Activity History screen.
///
/// The write is best-effort on purpose: recording that something happened must
/// never be able to fail the action itself. Failures are logged, not raised.
pub async fn record(db: &PgPool, user_id: Uuid, action: &str, target: &str, result: &str) {
    let res = sqlx::query(
        "INSERT INTO activity (id, user_id, action, target, result) \
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(Uuid::new_v4())
    .bind(user_id)
    .bind(action)
    .bind(target)
    .bind(result)
    .execute(db)
    .await;

    if let Err(err) = res {
        tracing::warn!(user_id = %user_id, "activity write failed: {err}");
    }
}
