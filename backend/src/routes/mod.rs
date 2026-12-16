use axum::routing::get;
use axum::Router;

use crate::state::AppState;

pub mod agents;
pub mod auth;
pub mod health;
pub mod tasks;
pub mod users;

/// All HTTP routes. Unversioned probes live at the root, product API under
/// `/api/v1`.
pub fn router() -> Router<AppState> {
    let api = Router::new()
        .route("/status", get(health::status))
        .nest("/auth", auth::router())
        .nest("/users", users::router())
        .route("/agents", get(agents::list).post(agents::create))
        .route(
            "/agents/{id}",
            get(agents::get_one)
                .patch(agents::update)
                .delete(agents::destroy),
        )
        .route("/tasks", get(tasks::list).post(tasks::create))
        .route("/tasks/{id}", get(tasks::get_one))
        .route("/summary", get(agents::summary));

    Router::new()
        .route("/health", get(health::health))
        .nest("/api/v1", api)
        .fallback(health::not_found)
}
