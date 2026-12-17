use axum::routing::{get, post};
use axum::Router;

use crate::state::AppState;

pub mod activity;
pub mod agents;
pub mod auth;
pub mod documents;
pub mod health;
pub mod marketplace;
pub mod memory;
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
        .route("/tasks/{id}", get(tasks::get_one).patch(tasks::update))
        .route("/summary", get(agents::summary))
        .route("/activity", get(activity::list))
        .route("/memory", get(memory::list).post(memory::create))
        .route("/memory/{id}", axum::routing::delete(memory::destroy))
        .route("/documents", get(documents::list).post(documents::create))
        .route(
            "/documents/{id}",
            get(documents::get_one).delete(documents::destroy),
        )
        .route("/marketplace", get(marketplace::list))
        .route("/marketplace/{slug}/install", post(marketplace::install))
        // Live channel; the token is passed as a query parameter because
        // browsers cannot set headers on a WebSocket handshake.
        .route("/ws", get(crate::ws::connect));

    Router::new()
        .route("/health", get(health::health))
        .nest("/api/v1", api)
        .fallback(health::not_found)
}
