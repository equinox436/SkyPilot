use axum::routing::{get, post};
use axum::Router;

use crate::state::AppState;

pub mod activity;
pub mod agents;
pub mod auth;
pub mod documents;
pub mod folders;
pub mod health;
pub mod integrations;
pub mod marketplace;
pub mod memory;
pub mod tasks;
pub mod users;
pub mod worker;
pub mod workflows;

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
        .route("/tasks/{id}/steps", get(tasks::steps))
        .route("/summary", get(agents::summary))
        .route("/activity", get(activity::list).post(activity::create))
        .route("/memory", get(memory::list).post(memory::create))
        .route("/memory/{id}", axum::routing::delete(memory::destroy))
        .route("/documents", get(documents::list).post(documents::create))
        .route(
            "/documents/{id}",
            get(documents::get_one).delete(documents::destroy),
        )
        // Approved folder access for the desktop agent.
        .route("/folders", get(folders::list).post(folders::create))
        .route("/folders/{id}", axum::routing::delete(folders::destroy))
        .route("/marketplace", get(marketplace::list))
        .route("/marketplace/{slug}/install", post(marketplace::install))
        // Saved plans: save one, re-run it, or forget it.
        .route("/workflows", get(workflows::list).post(workflows::create))
        .route(
            "/workflows/{id}",
            get(workflows::get_one).delete(workflows::destroy),
        )
        .route("/workflows/{id}/run", post(workflows::run))
        // Connected services: the catalog, then connect and disconnect.
        .route("/integrations", get(integrations::list))
        .route("/integrations/{id}/connect", post(integrations::connect))
        .route(
            "/integrations/{id}",
            axum::routing::delete(integrations::disconnect),
        )
        // Browser worker: claim work, narrate progress, report the outcome.
        .nest("/worker", worker::router())
        // Live channel; the token is passed as a query parameter because
        // browsers cannot set headers on a WebSocket handshake.
        .route("/ws", get(crate::ws::connect));

    Router::new()
        .route("/health", get(health::health))
        .nest("/api/v1", api)
        .fallback(health::not_found)
}
