use serde::Serialize;
use serde_json::Value;
use tokio::sync::broadcast;
use uuid::Uuid;

/// One live update pushed to the dashboard over the WebSocket channel.
///
/// Events are fan-out only: every connection subscribes to the same channel and
/// filters by `user_id`, so publishing is a single cheap send.
#[derive(Debug, Clone, Serialize)]
pub struct Envelope {
    /// What changed, e.g. `task.created`, `agent.deleted`, `activity.created`.
    pub kind: String,
    pub user_id: Uuid,
    /// Payload of the resource that changed.
    pub data: Value,
}

/// Creates the application-wide event bus. The sender lives in `AppState`.
pub fn channel() -> broadcast::Sender<Envelope> {
    let (tx, _rx) = broadcast::channel(512);
    tx
}

/// Publishes an event to every live connection owned by `user_id`.
///
/// A bus with no subscribers (nobody is looking at the dashboard) is normal,
/// so a failed send is not an error.
pub fn emit(
    events: &broadcast::Sender<Envelope>,
    user_id: Uuid,
    kind: &str,
    data: &impl Serialize,
) {
    let value = match serde_json::to_value(data) {
        Ok(value) => value,
        Err(err) => {
            tracing::warn!(kind, "event payload could not be serialised: {err}");
            return;
        }
    };
    let _ = events.send(Envelope {
        kind: kind.to_string(),
        user_id,
        data: value,
    });
}
